import type { CanvasDoc } from "@jiscribe/doc";
import { expect, type Locator, type Page } from "@playwright/test";

import { parseViewBox } from "./cdpTouch";
import {
	inShownScreen,
	selectors,
	type AnchorId,
	type ColorSectionId,
	type ToolTitle,
} from "./selectors";

/**
 * Shape data used for snapshot comparison of canvas state.
 * The `e` and `f` components of `transform` are the shape's center coordinates.
 */
export type ObjectSnapshot = {
	id: string | null;
	tag: string;
	/**
	 * Where the element is drawn: its own transform with the shift of the wrapper
	 * `<g>` around it folded in, which a move drag puts there while the element
	 * stays drawn from where the drag started (MovePreview). Null when neither
	 * carries one.
	 */
	transform: string | null;
	fill: string | null;
	stroke: string | null;
};

/** The canvas viewBox as numbers, in world units. */
export type ViewBox = {
	minX: number;
	minY: number;
	/** Visible world width; shrinks as the view zooms in. */
	width: number;
	/** Visible world height; shrinks as the view zooms in. */
	height: number;
};

/** Gap between the two viewBox reads that count the view as at rest (milliseconds). */
const VIEW_SETTLE_INTERVAL_MS = 150;

/** How long a fling may take to come to rest before the wait fails (milliseconds). */
const VIEW_SETTLE_TIMEOUT_MS = 10_000;

/**
 * Dragging within 20px of a viewport edge triggers canvas auto-scroll
 * (AUTO_SCROLL_THRESHOLD). Keep test coordinates inside this margin.
 */
export const AUTO_SCROLL_MARGIN = 25;

/**
 * Time a pan drag rests before lifting the button (milliseconds), so the release
 * carries no velocity and the view stops where the drag stopped
 * (FLING_RELEASE_IDLE_MS is 50). Not a synchronization wait: it is part of the
 * input being performed — steps dispatched back to back and released mid-motion
 * are a flick, and the view would fling past the target.
 */
const PAN_SETTLE_MS = 120;

/** Empty spot in content coordinates, clicked to deselect or commit text. */
const EMPTY_SPOT = { x: 70, y: 820 };

/**
 * Drives the canvas through the same UI operations a real user performs.
 *
 * No retries that would hide a failure: synchronization waits on state (an element appearing,
 * a count changing) rather than on time (waitForTimeout), so an operation that did not take
 * effect fails the test and surfaces as a product problem. Timed waits appear only where the
 * timing is part of the input itself, not a way to wait for a result (see PAN_SETTLE_MS).
 */
export class CanvasDriver {
	/**
	 * Screen origin (top-left) of the canvas area (the SVG), as of the last measurement.
	 *
	 * Every test is written in content coordinates, which are screen coordinates
	 * minus this origin. Chrome takes its layout space out of the canvas area —
	 * the full-width toolbar above it while the chrome is expanded, the shape
	 * library sidebar beside it — so the origin moves whenever the chrome changes
	 * form or the library opens or closes; the stencil bar, and the two pills
	 * the toolbar collapses into, float over the canvas and take none. Pan and
	 * zoom never move it: they only change the viewBox.
	 *
	 * Every driver operation that converts content coordinates re-measures this
	 * first, so its input lands where the caller meant even while the sidebar is
	 * open. toScreen() and toContent() stay synchronous and answer from the last
	 * measurement — fresh as of the driver call before them, so a spec that moves
	 * chrome by clicking the DOM itself and then converts reads the old origin.
	 * Open and close the sidebars through openStencilLibrary(),
	 * closeStencilLibrary(), openPropertyPanel(), closePropertyPanel(),
	 * toggleSidebars() or collapseSidebars(), and enter and leave preview
	 * through enterPreview() or exitPreview(), which re-measure.
	 *
	 * Coordinates from boundingBox() are screen coordinates — pass them through toContent()
	 * before handing them to the driver.
	 */
	private originX = 0;
	private originY = 0;

	constructor(readonly page: Page) {}

	/**
	 * Locator for what a selector matches on the screen in sight: with a `canvas`
	 * object opened, the file's own screen stays on the page under it (see
	 * {@link inShownScreen}).
	 */
	locate(selector: string): Locator {
		return this.page.locator(inShownScreen(selector));
	}

	/**
	 * Open the harness page and wait until it can be driven.
	 *
	 * @param search - Query string selecting a variant of the default page
	 *   (`"?noStencilLibrary"`, see mountPluginHarness); empty for the page itself
	 */
	async goto(search = "") {
		await this.page.goto(`/${search}`, { waitUntil: "networkidle" });
		// The canvas area rather than a preset: the stencil bar holding them is
		// absent on a variant that mounts expanded.
		await expect(this.locate(selectors.canvasArea).first()).toBeVisible();
		await this.measureOrigin();
	}

	/**
	 * Re-read the screen offset of the canvas area. As a flex child it has real
	 * size from mount, and its top-left sits one toolbar height down while the
	 * chrome is expanded (at the top while collapsed) and one open shape library
	 * to the right. querySelector rather than a locator: the multi-canvas
	 * page mounts two of them, and the first is the one the driver drives.
	 */
	private async measureOrigin() {
		const origin = await this.page.evaluate((canvasArea) => {
			const el = document.querySelector(canvasArea);
			const rect = el?.getBoundingClientRect();
			return { x: rect?.left ?? 0, y: rect?.top ?? 0 };
		}, inShownScreen(selectors.canvasArea));
		this.originX = origin.x;
		this.originY = origin.y;
	}

	/**
	 * Content coordinates to screen coordinates, against the origin as of the last driver
	 * operation. Used by the driver's own input methods, which re-measure first, and by tests
	 * that send raw screen coordinates over CDP (multi-touch and the like).
	 */
	toScreen(point: { x: number; y: number }): { x: number; y: number } {
		return { x: point.x + this.originX, y: point.y + this.originY };
	}

	/** Screen coordinates to content coordinates; apply to anything from boundingBox(). */
	toContent(point: { x: number; y: number }): { x: number; y: number } {
		return { x: point.x - this.originX, y: point.y - this.originY };
	}

	/** Drag in screen coordinates with intermediate events; internal, applies no conversion. */
	private async dragScreen(
		fromScreen: { x: number; y: number },
		toScreen: { x: number; y: number },
		steps = 8,
	) {
		await this.page.mouse.move(fromScreen.x, fromScreen.y);
		await this.page.mouse.down();
		await this.page.mouse.move(toScreen.x, toScreen.y, { steps });
		await this.page.mouse.up();
	}

	/** Snapshot every shape and connector, the uncommitted drafts left out. */
	async captureObjects(): Promise<ObjectSnapshot[]> {
		return this.page.evaluate(
			({
				objectSelector,
				connectorSelector,
				previewSelector,
				pendingConnectorSelector,
			}) =>
				[
					...document.querySelectorAll(
						`${objectSelector}, ${connectorSelector}`,
					),
				]
					// Both drafts reuse the real component and so carry the same data-kind
					// while the document holds nothing yet: the drag-drawing ghost, and the
					// connector being pulled from an anchor, which already carries the id
					// the commit will use. Counting either hands back an id the document
					// does not hold, and every later call naming it is silently ignored.
					.filter(
						(el) =>
							!el.closest(previewSelector) &&
							!el.closest(pendingConnectorSelector),
					)
					.map((el) => {
						// Colors come from emotion CSS rather than SVG attributes, so they
						// must be read from computed style (#38 / theme following). Values
						// are browser-normalized rgb(...).
						const style = getComputedStyle(el);
						// Same walk as connectorPoints: only the per-object wrapper carries a
						// bare translate; a shape's own groups carry matrix(...).
						let shiftX = 0;
						let shiftY = 0;
						for (
							let ancestor = el.parentElement;
							ancestor !== null;
							ancestor = ancestor.parentElement
						) {
							const shift =
								ancestor.getAttribute("data-canvas-export") === "flatten"
									? /^translate\(([^ ,)]+)[ ,]+([^ ,)]+)\)$/.exec(
											ancestor.getAttribute("transform") ?? "",
										)
									: null;
							if (shift) {
								shiftX += Number(shift[1]);
								shiftY += Number(shift[2]);
							}
						}
						const ownTransform = el.getAttribute("transform");
						const ownMatrix =
							/^matrix\(([^,]+), ([^,]+), ([^,]+), ([^,]+), ([^,]+), ([^)]+)\)$/.exec(
								ownTransform ?? "",
							);
						let transform = ownTransform;
						if (shiftX !== 0 || shiftY !== 0) {
							transform = ownMatrix
								? `matrix(${ownMatrix.slice(1, 5).join(", ")}, ${Number(ownMatrix[5]) + shiftX}, ${Number(ownMatrix[6]) + shiftY})`
								: `translate(${shiftX} ${shiftY})${ownTransform === null ? "" : ` ${ownTransform}`}`;
						}
						return {
							id: el.getAttribute("data-id"),
							tag: el.tagName.toLowerCase(),
							transform,
							fill: style.fill,
							stroke: style.stroke,
						};
					}),
			{
				objectSelector: inShownScreen(selectors.object),
				connectorSelector: inShownScreen(selectors.connectorPolyline),
				previewSelector: selectors.drawingPreview,
				pendingConnectorSelector: selectors.pendingConnector,
			},
		);
	}

	/**
	 * Drag in content coordinates with intermediate events; gesture recognition needs the steps.
	 * Convert boundingBox-derived coordinates with toContent() first.
	 */
	async drag(
		from: { x: number; y: number },
		to: { x: number; y: number },
		steps = 8,
	) {
		await this.measureOrigin();
		await this.dragScreen(this.toScreen(from), this.toScreen(to), steps);
	}

	/**
	 * Turn the wheel at a point: ctrl zooms the canvas, otherwise it scrolls. The pointer is
	 * moved into place first so the wheel event's target is settled.
	 */
	async wheel(
		point: { x: number; y: number },
		{
			deltaX = 0,
			deltaY = 0,
			ctrl = false,
		}: { deltaX?: number; deltaY?: number; ctrl?: boolean },
	) {
		await this.measureOrigin();
		const screen = this.toScreen(point);
		await this.page.mouse.move(screen.x, screen.y);
		if (ctrl) {
			await this.page.keyboard.down("Control");
		}
		await this.page.mouse.wheel(deltaX, deltaY);
		if (ctrl) {
			await this.page.keyboard.up("Control");
		}
	}

	/**
	 * Drag as far as press-then-move, run `inspect` while still held, then release. Snap guides
	 * exist in the DOM only during the drag and are cleared on dragEnd, so guide assertions have
	 * to happen inside this callback.
	 *
	 * @param from - Start point in content coordinates, not screen coordinates
	 * @param to - End point in content coordinates; the pointer is left held here
	 * @param inspect - Runs with the button still down; the release happens even if it throws
	 * @param options.steps - Intermediate pointer moves, which gesture recognition needs
	 * @param options.ctrl - Hold Control through the drag, for verifying snap suppression
	 * @param options.shift - Hold Shift through the drag, for verifying axis lock
	 */
	async dragInspecting(
		from: { x: number; y: number },
		to: { x: number; y: number },
		inspect: () => Promise<void>,
		{
			steps = 10,
			ctrl = false,
			shift = false,
		}: { steps?: number; ctrl?: boolean; shift?: boolean } = {},
	) {
		await this.measureOrigin();
		const fromScreen = this.toScreen(from);
		const toScreen = this.toScreen(to);
		await this.page.mouse.move(fromScreen.x, fromScreen.y);
		await this.page.mouse.down();
		if (ctrl) {
			await this.page.keyboard.down("Control");
		}
		if (shift) {
			await this.page.keyboard.down("Shift");
		}
		await this.page.mouse.move(toScreen.x, toScreen.y, { steps });
		try {
			await inspect();
		} finally {
			await this.page.mouse.up();
			if (ctrl) {
				await this.page.keyboard.up("Control");
			}
			if (shift) {
				await this.page.keyboard.up("Shift");
			}
		}
	}

	/** Locator for the visible snap guides on an axis: x is vertical, y is horizontal. */
	snapGuides(axis: "x" | "y") {
		return this.locate(`[data-testid="snap-guide:${axis}"]`);
	}

	/**
	 * Alignment coordinates of the visible snap guides on an axis: x1 for a vertical x-axis
	 * guide, y1 for a horizontal y-axis guide. At the default viewport (zoom 1, no pan) SVG
	 * coordinates equal screen coordinates.
	 */
	async snapGuideCoordinates(axis: "x" | "y"): Promise<number[]> {
		return this.snapGuides(axis).evaluateAll(
			(guides, attr) => guides.map((el) => Number(el.getAttribute(attr))),
			axis === "x" ? "x1" : "y1",
		);
	}

	/** Locator for the visible axis-lock guides on an axis: x is vertical, y is horizontal. */
	axisLockGuides(axis: "x" | "y") {
		return this.locate(`[data-testid="axis-lock-guide:${axis}"]`);
	}

	/**
	 * Locked-axis coordinates of the visible axis-lock guides: x1 for a vertical x-axis guide,
	 * y1 for a horizontal y-axis guide. At the default viewport (zoom 1, no pan) SVG coordinates
	 * equal screen coordinates.
	 */
	async axisLockGuideCoordinates(axis: "x" | "y"): Promise<number[]> {
		return this.axisLockGuides(axis).evaluateAll(
			(guides, attr) => guides.map((el) => Number(el.getAttribute(attr))),
			axis === "x" ? "x1" : "y1",
		);
	}

	/**
	 * Right-button drag, used to pan the viewport. The pointer rests before lifting
	 * (see {@link PAN_SETTLE_MS}), so the pan ends exactly where the drag did.
	 *
	 * @param options.fling - Skip the rest, letting the release keep its velocity so
	 *   a fling follows (inertial scrolling). The steps are dispatched back to
	 *   back, so the resulting speed is not a controlled quantity — a spec that
	 *   measures the fling should drive the mouse itself.
	 */
	async rightDrag(
		from: { x: number; y: number },
		to: { x: number; y: number },
		steps = 8,
		options: { fling?: boolean } = {},
	) {
		await this.buttonDrag("right", from, to, steps, options);
	}

	/**
	 * Middle-button drag, used to pan the viewport (#159). Like the right button it routes to
	 * CanvasEventHandler, so it pans even when started over a shape.
	 *
	 * @param options.fling - As for {@link rightDrag}.
	 */
	async middleDrag(
		from: { x: number; y: number },
		to: { x: number; y: number },
		steps = 8,
		options: { fling?: boolean } = {},
	) {
		await this.buttonDrag("middle", from, to, steps, options);
	}

	/** Shared body of the auxiliary-button pan drags. */
	private async buttonDrag(
		button: "right" | "middle",
		from: { x: number; y: number },
		to: { x: number; y: number },
		steps: number,
		{ fling = false }: { fling?: boolean },
	) {
		await this.measureOrigin();
		const fromScreen = this.toScreen(from);
		const toScreen = this.toScreen(to);
		await this.page.mouse.move(fromScreen.x, fromScreen.y);
		await this.page.mouse.down({ button });
		await this.page.mouse.move(toScreen.x, toScreen.y, { steps });
		if (!fling) {
			await this.page.waitForTimeout(PAN_SETTLE_MS);
		}
		await this.page.mouse.up({ button });
	}

	/** Middle-click a content coordinate (#159); asserts nothing about the selection. */
	async middleClickAt(point: { x: number; y: number }) {
		await this.measureOrigin();
		const screen = this.toScreen(point);
		await this.page.mouse.click(screen.x, screen.y, { button: "middle" });
	}

	/**
	 * What each selection outline boxes, in drawing order: a picked part, or an
	 * object (selectors.selectionOutline). Read off the attributes rather than by
	 * visibility, an outline being a fill-less rect.
	 */
	async selectionOutlineKinds(): Promise<("part" | "object")[]> {
		return this.page.evaluate(
			({ outlineSelector, partOutlineSelector }) =>
				[...document.querySelectorAll(outlineSelector)].map((outline) =>
					outline.matches(partOutlineSelector) ? "part" : "object",
				),
			{
				outlineSelector: inShownScreen(selectors.selectionOutline),
				partOutlineSelector: selectors.partOutline,
			},
		);
	}

	/**
	 * Whether `element` comes before the selection overlay in the DOM, which is
	 * what draws it under the outlines, SVG painting in document order. Throws
	 * when no outline layer is drawn, nothing being selected.
	 */
	async isDrawnUnderSelectionOutline(element: Locator): Promise<boolean> {
		return element.evaluate((node, overlaySelector) => {
			const overlay = document.querySelector(overlaySelector);
			if (overlay === null) {
				throw new Error("no selection overlay drawn");
			}
			return (
				(node.compareDocumentPosition(overlay) &
					Node.DOCUMENT_POSITION_FOLLOWING) !==
				0
			);
		}, inShownScreen(selectors.selectionOverlay));
	}

	/**
	 * data-id list of the currently shown controls (selection handles, connection anchors).
	 * Controls are mounted only while visible, so this is exactly the visible set.
	 */
	async visibleControlIds(): Promise<string[]> {
		return this.page.evaluate(
			(controlSelector) =>
				[...document.querySelectorAll(controlSelector)]
					.map((el) => {
						const id = el.getAttribute("data-id");
						if (id === null) {
							return null;
						}
						// Vertex handles address a model part; every other control
						// carries an action.
						const marker =
							el.getAttribute("data-action") ?? el.getAttribute("data-part");
						return marker === null ? id : `${id}/${marker}`;
					})
					.filter((descriptor): descriptor is string => descriptor !== null),
			inShownScreen(selectors.control),
		);
	}

	/**
	 * The corners of the transform frame (the box the resize handles sit on), read
	 * off the centers of its four corner handles. The frame of a single selection
	 * is the selected object's, a group's included; a multi-selection's is the box
	 * around all of it.
	 *
	 * @returns Content coordinates, named after the handle each was read from, so
	 *   on a rotated frame they are the turned corners and on a flipped one they
	 *   trade places; null while no corner handle is drawn (nothing selected, a
	 *   move drag in progress, a text edit open, a type declaring none)
	 */
	async transformFrameCorners(): Promise<Record<
		"topLeft" | "topRight" | "bottomRight" | "bottomLeft",
		{ x: number; y: number }
	> | null> {
		await this.measureOrigin();
		const screenCorners = await this.page.evaluate(
			(cornerSelectors) => {
				const centers = cornerSelectors.map((selector) => {
					const handle = document.querySelector(selector);
					const matrix =
						handle instanceof SVGCircleElement ? handle.getScreenCTM() : null;
					if (!(handle instanceof SVGCircleElement) || matrix === null) {
						return null;
					}
					const center = new DOMPoint(
						handle.cx.baseVal.value,
						handle.cy.baseVal.value,
					).matrixTransform(matrix);
					return { x: center.x, y: center.y };
				});
				return centers.every((center) => center !== null) ? centers : null;
			},
			[
				inShownScreen(selectors.transformControl("topLeft")),
				inShownScreen(selectors.transformControl("topRight")),
				inShownScreen(selectors.transformControl("bottomRight")),
				inShownScreen(selectors.transformControl("bottomLeft")),
			],
		);
		if (screenCorners === null) {
			return null;
		}
		const [topLeft, topRight, bottomRight, bottomLeft] = screenCorners.map(
			(corner) => this.toContent(corner),
		);
		return { topLeft, topRight, bottomRight, bottomLeft };
	}

	/**
	 * The four corners of the box an object is drawn in, its own rotation and
	 * flip applied: the element's `getBBox` (its geometry before its transform,
	 * stroke left out) carried through its screen matrix. Unlike boundingBox(),
	 * which gives the upright box around a rotated shape, these are the turned
	 * corners themselves.
	 *
	 * @param id - data-id of the object; for a type drawn as a `<g>` (text) the
	 *   box is the union of what the group holds
	 * @returns Content coordinates, in the order top-left, top-right,
	 *   bottom-right, bottom-left of the unrotated box
	 */
	async drawnCorners(id: string): Promise<Array<{ x: number; y: number }>> {
		await this.measureOrigin();
		const screenCorners = await this.objectById(id).evaluate((el) => {
			if (!(el instanceof SVGGraphicsElement)) {
				throw new Error("the object is not an SVG graphics element");
			}
			const matrix = el.getScreenCTM();
			if (matrix === null) {
				throw new Error("the object has no screen matrix");
			}
			const box = el.getBBox();
			return [
				[box.x, box.y],
				[box.x + box.width, box.y],
				[box.x + box.width, box.y + box.height],
				[box.x, box.y + box.height],
			].map(([x, y]) => {
				const corner = new DOMPoint(x, y).matrixTransform(matrix);
				return { x: corner.x, y: corner.y };
			});
		});
		return screenCorners.map((corner) => this.toContent(corner));
	}

	/**
	 * The ids the canvas holds selected, as the host's imperative handle reports
	 * them (`selection.getSelectedIds`): a group clicked through one of its
	 * members reads as the group's id, which the DOM carries nowhere.
	 *
	 * @returns Empty when nothing is selected
	 */
	async selectedObjectIds(): Promise<string[]> {
		return this.page.evaluate(() => {
			const handle = (
				window as unknown as {
					__canvasHandle?: { selection: { getSelectedIds(): string[] } } | null;
				}
			).__canvasHandle;
			if (!handle) {
				throw new Error("__canvasHandle is not published by this page");
			}
			return handle.selection.getSelectedIds();
		});
	}

	/**
	 * The SVG the host's imperative handle exports (`export.toSvgString`): the
	 * drawing, the `<title>` it opens with, and the `.jis` source it embeds.
	 *
	 * @param options `document: "open"` for that of the canvas object opened, instead of
	 *   the whole file
	 */
	async exportedSvgText(
		options: { document?: "file" | "open" } = {},
	): Promise<string> {
		const svgText = await this.page.evaluate((exportOptions) => {
			const handle = (
				window as unknown as {
					__canvasHandle?: {
						export: {
							toSvgString(options: object): Promise<string | null>;
						};
					} | null;
				}
			).__canvasHandle;
			if (!handle) {
				throw new Error("__canvasHandle is not published by this page");
			}
			return handle.export.toSvgString(exportOptions);
		}, options);
		if (svgText === null) {
			throw new Error("the canvas is not mounted");
		}
		return svgText;
	}

	/**
	 * The document as the canvas would save it, read back out of the `.jis` source
	 * an SVG export embeds — the same state-to-document conversion a save goes
	 * through.
	 *
	 * @param options As for {@link exportedSvgText}
	 */
	async savedDoc(
		options: { document?: "file" | "open" } = {},
	): Promise<CanvasDoc> {
		// Loaded here rather than at the top: every suite's workers read this file,
		// and the package root would bring the parser and the ops along with it.
		const { extractCanvasSourceFromSvgText } = await import("@jiscribe/doc");
		const sourceText = extractCanvasSourceFromSvgText(
			await this.exportedSvgText(options),
		);
		if (sourceText === null) {
			throw new Error("the export embeds no source");
		}
		return JSON.parse(sourceText) as CanvasDoc;
	}

	/** Whether a specific control is shown; the descriptor is "<data-id>/<data-action or data-part>". */
	async isControlVisible(controlDescriptor: string): Promise<boolean> {
		return (await this.visibleControlIds()).includes(controlDescriptor);
	}

	/** Whether any control is shown; a cheap check for something being selected. */
	async hasAnyControl(): Promise<boolean> {
		return (await this.visibleControlIds()).length > 0;
	}

	/**
	 * Pick a tool, drag to draw a shape, and return the new shape's data-id. The shape is
	 * auto-selected right after drawing and the ObjectMenu appears.
	 *
	 * @param options.shift - Hold Shift through the drag, for verifying the polyline axis lock
	 * @param options.inspect - Runs with the button still down, like dragInspecting
	 */
	async drawShape(
		tool: ToolTitle,
		from: { x: number; y: number },
		to: { x: number; y: number },
		{
			shift = false,
			inspect,
		}: { shift?: boolean; inspect?: () => Promise<void> } = {},
	): Promise<string> {
		const before = await this.captureObjects();
		const beforeIds = new Set(before.map((obj) => obj.id));

		await this.locate(selectors.toolButton(tool)).click();

		// Clicking the tool sets drawing mode (state.mode "draw"), but that is an async React
		// update: dragging the canvas before it arms leaves CanvasEventHandler seeing
		// no armed tool, giving area selection instead of drawing. An armed tool button
		// takes cursor: crosshair (grab when not armed), so wait on that before dragging.
		await expect
			.poll(
				() =>
					this.locate(selectors.toolButton(tool)).evaluate(
						(el) => getComputedStyle(el).cursor,
					),
				{ message: `${tool} tool enters drawing mode` },
			)
			.toBe("crosshair");

		if (shift || inspect) {
			await this.dragInspecting(from, to, inspect ?? (async () => {}), {
				shift,
			});
		} else {
			await this.drag(from, to);
		}

		// Wait for the new object to appear; if it does not, the operation had no effect.
		await expect
			.poll(async () => (await this.captureObjects()).length, {
				message: `${tool} creates a new shape`,
			})
			.toBe(before.length + 1);

		const after = await this.captureObjects();
		const created = after.find((obj) => !beforeIds.has(obj.id));
		if (!created?.id) {
			throw new Error(
				`cannot read the data-id of the shape created by ${tool}`,
			);
		}
		return created.id;
	}

	/**
	 * Pick a shape from a category flyout (a plugin-provided record, say), drag to draw it, and
	 * return the new shape's data-id. Use drawShape for top-level tools.
	 */
	async drawShapeFromFlyout(
		categoryId: string,
		presetId: string,
		from: { x: number; y: number },
		to: { x: number; y: number },
	): Promise<string> {
		const before = await this.captureObjects();
		const beforeIds = new Set(before.map((obj) => obj.id));

		await this.locate(selectors.categoryButton(categoryId)).click();
		const item = this.locate(selectors.shapeItem(presetId));
		await expect(item).toBeVisible();
		await item.click();

		// Unlike a tool button a flyout item has no armed cursor of its own, so the canvas's
		// cursor: crosshair is the signal that drawing mode was entered.
		await expect
			.poll(() => this.isDrawingMode(), {
				message: `clicking ${presetId} enters drawing mode`,
			})
			.toBe(true);

		await this.drag(from, to);

		// Wait for the new object to appear; if it does not, the operation had no effect.
		await expect
			.poll(async () => (await this.captureObjects()).length, {
				message: `${presetId} creates a new shape`,
			})
			.toBe(before.length + 1);

		const after = await this.captureObjects();
		const created = after.find((obj) => !beforeIds.has(obj.id));
		if (!created?.id) {
			throw new Error(
				`cannot read the data-id of the shape created by ${presetId}`,
			);
		}
		return created.id;
	}

	/**
	 * Add a click-placed shape at the canvas center from its tool button and return the
	 * new data-id. StencilLibraryItemHandler places these outright rather than by diagonal drag,
	 * so they need this instead of drawShape's crosshair-wait-then-drag.
	 */
	async placeShape(tool: ToolTitle): Promise<string> {
		const before = await this.captureObjects();
		const beforeIds = new Set(before.map((obj) => obj.id));

		await this.locate(selectors.toolButton(tool)).click();

		await expect
			.poll(async () => (await this.captureObjects()).length, {
				message: `${tool} places a new shape`,
			})
			.toBe(before.length + 1);

		const created = (await this.captureObjects()).find(
			(obj) => !beforeIds.has(obj.id),
		);
		if (!created?.id) {
			throw new Error(`cannot read the data-id of the shape placed by ${tool}`);
		}
		return created.id;
	}

	/**
	 * Add a click-placed shape from a category flyout and return the new data-id. The
	 * flyout counterpart of placeShape: a preset whose type is created without a bounds
	 * drag (`supportsBounds: false`) is placed by the click that picks it, so there is no
	 * crosshair to wait for and nothing to drag.
	 */
	async placeShapeFromFlyout(
		categoryId: string,
		presetId: string,
	): Promise<string> {
		const before = await this.captureObjects();
		const beforeIds = new Set(before.map((obj) => obj.id));

		await this.locate(selectors.categoryButton(categoryId)).click();
		const item = this.locate(selectors.shapeItem(presetId));
		await expect(item).toBeVisible();
		await item.click();

		await expect
			.poll(async () => (await this.captureObjects()).length, {
				message: `${presetId} places a new shape`,
			})
			.toBe(before.length + 1);

		const created = (await this.captureObjects()).find(
			(obj) => !beforeIds.has(obj.id),
		);
		if (!created?.id) {
			throw new Error(
				`cannot read the data-id of the shape placed by ${presetId}`,
			);
		}
		return created.id;
	}

	/**
	 * Open the shape library sidebar from the toolbar toggle and wait for its panel. The
	 * panel takes its width out of the canvas area, so the canvas origin is re-measured
	 * before returning and content coordinates keep meaning the same place.
	 */
	async openStencilLibrary() {
		await this.locate(selectors.stencilLibraryToggle).click();
		await expect(this.locate(selectors.stencilLibraryPanel)).toBeVisible();
		await this.measureOrigin();
	}

	/**
	 * Close the sidebar from its own close button, which unmounts it; the counterpart of
	 * openStencilLibrary, re-measuring the origin the same way. The chrome stays
	 * expanded (see collapseSidebars).
	 */
	async closeStencilLibrary() {
		await this.locate(selectors.stencilLibraryPanelClose).click();
		await expect(this.locate(selectors.stencilLibraryPanel)).toHaveCount(0);
		await this.measureOrigin();
	}

	/**
	 * Press the toolbar's switch for both sidebars and wait for the chrome's form
	 * (`aria-expanded`) to flip (see the `toggleSidebars` command for which panels
	 * expanding brings). The shape library takes its width out of the canvas area
	 * and the full-width toolbar its height, so the origin is re-measured before
	 * returning, as openStencilLibrary does.
	 */
	async toggleSidebars() {
		const sidebarsToggle = this.locate(selectors.sidebarsToggle);
		const wasExpanded =
			(await sidebarsToggle.getAttribute("aria-expanded")) === "true";
		await sidebarsToggle.click();
		await expect(sidebarsToggle).toHaveAttribute(
			"aria-expanded",
			String(!wasExpanded),
		);
		await this.measureOrigin();
	}

	/**
	 * Collapse the chrome through the switch for both sidebars when it is
	 * expanded, and do nothing when it is not: the way back to the corner pills,
	 * the stencil bar and the ObjectMenu, which a panel's own close button does not
	 * take. Each panel's open flag is kept for the next expand.
	 */
	async collapseSidebars() {
		const sidebarsToggle = this.locate(selectors.sidebarsToggle);
		if ((await sidebarsToggle.getAttribute("aria-expanded")) === "true") {
			await this.toggleSidebars();
		}
	}

	/**
	 * Open the properties sidebar from the toolbar toggle and wait for its panel.
	 * It takes its width off the right of the canvas area, but opening it from
	 * collapsed expands the chrome (with this panel alone open), bringing the
	 * full-width toolbar back above the canvas, so the origin is re-measured.
	 */
	async openPropertyPanel() {
		await this.locate(selectors.propertyPanelToggle).click();
		await expect(this.locate(selectors.propertyPanel)).toBeVisible();
		await this.measureOrigin();
	}

	/**
	 * Open the properties sidebar as openPropertyPanel() does, and return a map
	 * from a content point taken before the opening to the content point of the
	 * same spot on the drawing after it. The drawing stays put on screen while
	 * the full-width toolbar the sidebar brings back moves the canvas origin, so
	 * a point on a shape drawn before has other content coordinates after.
	 */
	async openPropertyPanelWithContentShift(): Promise<
		(point: { x: number; y: number }) => { x: number; y: number }
	> {
		await this.measureOrigin();
		const originBefore = { x: this.originX, y: this.originY };
		await this.openPropertyPanel();
		const shift = {
			x: originBefore.x - this.originX,
			y: originBefore.y - this.originY,
		};
		return (point) => ({ x: point.x + shift.x, y: point.y + shift.y });
	}

	/**
	 * Press the toolbar's preview toggle and wait for the preview's exit to show.
	 * Entering hides the full-width toolbar and both sidebars, so the origin
	 * moves while the drawing stays put on screen.
	 *
	 * @returns A map from a content point taken before entering to the content
	 *   point of the same spot on the drawing after, as
	 *   openPropertyPanelWithContentShift returns
	 */
	async enterPreview(): Promise<
		(point: { x: number; y: number }) => { x: number; y: number }
	> {
		return this.togglePreviewWithContentShift(true);
	}

	/**
	 * Press the preview's exit and wait for it to go and the toolbar's toggle to
	 * show unpressed again; the counterpart of enterPreview(). Escape leaves too
	 * (pressEscape), without re-measuring.
	 *
	 * @returns The same kind of map as enterPreview(), for the chrome coming back
	 */
	async exitPreview(): Promise<
		(point: { x: number; y: number }) => { x: number; y: number }
	> {
		return this.togglePreviewWithContentShift(false);
	}

	private async togglePreviewWithContentShift(
		isEntering: boolean,
	): Promise<(point: { x: number; y: number }) => { x: number; y: number }> {
		await this.measureOrigin();
		const originBefore = { x: this.originX, y: this.originY };
		const previewToggle = this.locate(selectors.previewToggle);
		const previewExit = this.locate(selectors.previewExit);
		if (isEntering) {
			await previewToggle.click();
			await expect(previewExit).toBeVisible();
		} else {
			await previewExit.click();
			await expect(previewExit).toHaveCount(0);
			await expect(previewToggle).toHaveAttribute("aria-pressed", "false");
		}
		await this.measureOrigin();
		const shift = {
			x: originBefore.x - this.originX,
			y: originBefore.y - this.originY,
		};
		return (point) => ({ x: point.x + shift.x, y: point.y + shift.y });
	}

	/**
	 * Close the properties sidebar from its own close button, which unmounts it; the
	 * counterpart of openPropertyPanel, re-measuring the origin the same way. The
	 * chrome stays expanded (see collapseSidebars).
	 */
	async closePropertyPanel() {
		await this.locate(selectors.propertyPanelClose).click();
		await expect(this.locate(selectors.propertyPanel)).toHaveCount(0);
		await this.measureOrigin();
	}

	/**
	 * Whether a shape is armed to be drawn, read off the canvas cursor (crosshair while armed).
	 * False while Space is held, whose grab outranks the crosshair. It is the canvas that is
	 * watched rather than the button that armed it, because a stencil item can unmount on the
	 * pointerup that picks it.
	 */
	async isDrawingMode(): Promise<boolean> {
		const cursor = await this.locate(selectors.canvasArea).evaluate(
			(el) => getComputedStyle(el).cursor,
		);
		return cursor === "crosshair";
	}

	/**
	 * Wait until the gesture recognizer has consumed the pointer events a click just queued.
	 *
	 * GestureRecognizer batches pointer input into one requestAnimationFrame run, while
	 * keyboard shortcuts are handled synchronously on keydown. A keystroke sent right after
	 * a click therefore reaches the canvas first: Enter opens the text editor, and the
	 * click's batch a frame later reselects the shape and closes it again. Two frames:
	 * the batch commits inside the first (useGestureRecognizer wraps it in flushSync),
	 * and the second covers the fallback where a heavy document hands the commit back to
	 * React's scheduler.
	 *
	 * Not a timed wait — it rests on the frame boundary the recognizer schedules against.
	 * A click that changes the DOM is followed by an assertion on that change; this covers
	 * the clicks whose effect is invisible, such as re-clicking an already-selected shape.
	 */
	private async waitForGestureBatch() {
		await this.page.evaluate(
			() =>
				new Promise((resolve) =>
					requestAnimationFrame(() =>
						requestAnimationFrame(() => resolve(null)),
					),
				),
		);
	}

	/** Click a shape to select it and wait for its control handles. */
	async selectAt(point: { x: number; y: number }) {
		await this.measureOrigin();
		const screen = this.toScreen(point);
		await this.page.mouse.click(screen.x, screen.y);
		await this.waitForGestureBatch();
		await expect(this.locate(selectors.control).first()).toBeVisible();
	}

	/**
	 * Left-click a content coordinate, asserting nothing about the selection. For targets where
	 * selectAt's assumption of a control handle does not hold, such as connectors.
	 */
	async clickAt(point: { x: number; y: number }) {
		await this.measureOrigin();
		const screen = this.toScreen(point);
		await this.page.mouse.click(screen.x, screen.y);
		await this.waitForGestureBatch();
	}

	/**
	 * Ctrl-click a content coordinate to add to or toggle the selection. A raw page.mouse.click
	 * skips the coordinate conversion, so additive selection must go through this.
	 */
	async ctrlClickAt(point: { x: number; y: number }) {
		await this.measureOrigin();
		const screen = this.toScreen(point);
		await this.page.keyboard.down("Control");
		await this.page.mouse.click(screen.x, screen.y);
		await this.page.keyboard.up("Control");
		await this.waitForGestureBatch();
	}

	/**
	 * Shift-click a content coordinate to add to or toggle the selection. Shift is
	 * additive alongside Ctrl/Meta; it only locks an axis once a drag starts.
	 */
	async shiftClickAt(point: { x: number; y: number }) {
		await this.measureOrigin();
		const screen = this.toScreen(point);
		await this.page.keyboard.down("Shift");
		await this.page.mouse.click(screen.x, screen.y);
		await this.page.keyboard.up("Shift");
		await this.waitForGestureBatch();
	}

	/** Click empty space to deselect, committing any text edit in progress. */
	async deselect() {
		await this.measureOrigin();
		const screen = this.toScreen(EMPTY_SPOT);
		await this.page.mouse.click(screen.x, screen.y);
		await expect(this.locate(selectors.control)).toHaveCount(0);
	}

	/**
	 * Wait until the text editor is open and its surface can accept input. Keystrokes sent
	 * before then fall through to the canvas, and a newline among them restarts editing, so the
	 * value ends up confusingly partial rather than empty (#237). Always call this before typing.
	 */
	async waitForTextEditor() {
		await expect(this.locate(selectors.textEditor)).toBeVisible();
		await expect(this.textEditorSurface()).toBeFocused();
	}

	/** Double-click to open the text editor and type; commit with commitText(). */
	async typeTextAt(point: { x: number; y: number }, text: string) {
		await this.measureOrigin();
		const screen = this.toScreen(point);
		await this.page.mouse.dblclick(screen.x, screen.y);
		await this.waitForTextEditor();
		await this.page.keyboard.type(text);
	}

	/**
	 * Open the text editor and put `text` in place of what the slot already holds.
	 * The editor opens with the caret at the end of the existing value, so
	 * typeTextAt would append to a stencil that drops its shape in pre-filled.
	 */
	async replaceTextAt(point: { x: number; y: number }, text: string) {
		await this.typeTextAt(point, "");
		await this.textEditorSurface().fill(text);
	}

	/** Commit a text edit by clicking outside; Escape cancels, so it is not used here. */
	async commitText() {
		await this.measureOrigin();
		const screen = this.toScreen(EMPTY_SPOT);
		await this.page.mouse.click(screen.x, screen.y);
		await expect(this.locate(selectors.textEditor)).toHaveCount(0);
	}

	/** Cancel a text edit with Escape. */
	async cancelText() {
		await this.page.keyboard.press("Escape");
		await expect(this.locate(selectors.textEditor)).toHaveCount(0);
	}

	/**
	 * Locator for the surface being edited, inside the `text-editor` wrapper: the
	 * editor's contenteditable div, a shape's and a connector label's alike.
	 */
	textEditorSurface() {
		return this.locate(`${selectors.textEditor} [contenteditable="true"]`);
	}

	/**
	 * Everything the driver reads back off the open editor, gathered in one page
	 * call.
	 */
	private async probeTextEditor(): Promise<{
		focused: boolean;
		text: string;
		selection: { start: number; end: number } | null;
		scrollTop: number;
	} | null> {
		return this.page.evaluate((sel) => {
			const surface = document.querySelector(`${sel} [contenteditable="true"]`);
			if (!(surface instanceof HTMLElement)) {
				return null;
			}
			const focused = document.activeElement === surface;
			// The contenteditable surface, walked the way the editor itself
			// serializes it (editableTextDom): text nodes plus <br> and the block
			// per line the browser may leave behind, with the trailing break dropped
			// as the padding that gives an empty last line its line box.
			const units: { node: Node; start: number }[] = [];
			let raw = "";
			const visit = (parent: Node): void => {
				for (const child of parent.childNodes) {
					if (child.nodeType === Node.TEXT_NODE) {
						units.push({ node: child, start: raw.length });
						raw += (child as Text).data;
						continue;
					}
					if (child.nodeType !== Node.ELEMENT_NODE) {
						continue;
					}
					if (child.nodeName === "BR") {
						units.push({ node: child, start: raw.length });
						raw += "\n";
						continue;
					}
					if (
						(child.nodeName === "DIV" || child.nodeName === "P") &&
						units.length > 0
					) {
						units.push({ node: child, start: raw.length });
						raw += "\n";
					}
					visit(child);
				}
			};
			visit(surface);
			const text = raw.endsWith("\n") ? raw.slice(0, -1) : raw;

			const offsetOf = (node: Node, offset: number): number => {
				if (node.nodeType === Node.TEXT_NODE) {
					const unit = units.find((candidate) => candidate.node === node);
					return unit
						? Math.min(unit.start + offset, text.length)
						: text.length;
				}
				const position = document.createRange();
				position.setStart(node, offset);
				for (const unit of units) {
					if (position.comparePoint(unit.node, 0) >= 0) {
						return Math.min(unit.start, text.length);
					}
				}
				return text.length;
			};

			const selection = document.getSelection();
			const anchorNode = selection?.anchorNode ?? null;
			const focusNode = selection?.focusNode ?? null;
			const range =
				selection && anchorNode && focusNode && surface.contains(anchorNode)
					? (() => {
							const anchor = offsetOf(anchorNode, selection.anchorOffset);
							const focus = offsetOf(focusNode, selection.focusOffset);
							return {
								start: Math.min(anchor, focus),
								end: Math.max(anchor, focus),
							};
						})()
					: null;

			return { focused, text, selection: range, scrollTop: surface.scrollTop };
		}, inShownScreen(selectors.textEditor));
	}

	/** Whether the surface being edited has focus. */
	async isTextEditorFocused(): Promise<boolean> {
		return (await this.probeTextEditor())?.focused ?? false;
	}

	/**
	 * The text the open editor holds. The editor is a contenteditable div, which
	 * has no value to assert with `toHaveValue`, so it is read.
	 *
	 * @returns The text, or null when no editor is open
	 */
	async textEditorText(): Promise<string | null> {
		return (await this.probeTextEditor())?.text ?? null;
	}

	/**
	 * Vertical alignment of the editor being edited, derived from the align-items its flex
	 * wrapper was given. Read as written: the computed name differs between browsers (see
	 * foreignObjectToSvgText).
	 */
	async textEditorVerticalAlign(): Promise<"top" | "middle" | "bottom" | null> {
		return this.page.evaluate((sel) => {
			const wrapper = document.querySelector<HTMLElement>(sel);
			if (!wrapper) {
				return null;
			}
			const align = wrapper.style.alignItems;
			if (align === "flex-start") {
				return "top";
			}
			if (align === "flex-end") {
				return "bottom";
			}
			if (align === "center") {
				return "middle";
			}
			return null;
		}, inShownScreen(selectors.textEditor));
	}

	/** Scroll position of the surface being edited. */
	async textEditorScrollTop(): Promise<number> {
		return (await this.probeTextEditor())?.scrollTop ?? 0;
	}

	/**
	 * Selection range of the surface being edited, in the same UTF-16 offsets a
	 * textarea's selectionStart / selectionEnd count in.
	 */
	async textEditorSelection(): Promise<{ start: number; end: number } | null> {
		return (await this.probeTextEditor())?.selection ?? null;
	}

	/**
	 * The text a shape draws, one entry per element it is split into: an unstyled
	 * body is one entry, a body styled per range is one entry per run.
	 *
	 * Reads whichever element is drawing the text: the editor's own surface while an
	 * editor is open (the shape's overlay goes blank then), the overlay once the
	 * edit is committed. An editor open on another shape would therefore be read
	 * instead, so this is for the shape being worked on.
	 *
	 * @param objectId - data-id of the shape whose overlay is read when no editor is open
	 * @returns One entry per drawn part in document order, with the typography it is
	 *   drawn with (browser-normalized: fontWeight as a number, colors as rgb(...));
	 *   `textDecoration` is the part's own computed `text-decoration-line`, which is
	 *   not inherited, so a line the whole slot carries reads "none" on its parts;
	 *   `backgroundColor` is the ground of a highlight or inline code, and `link` the
	 *   address of the `<a>` that holds the part's text, null for a part without one;
	 *   empty when nothing draws the text
	 */
	async drawnTextRuns(objectId: string): Promise<
		{
			text: string;
			color: string;
			fontSize: string;
			fontFamily: string;
			fontWeight: string;
			fontStyle: string;
			textDecoration: string;
			backgroundColor: string;
			link: string | null;
		}[]
	> {
		return this.page.evaluate(
			({ shapeSelector, editorSelector }) => {
				const editor = document.querySelector(
					`${editorSelector} [contenteditable="true"]`,
				);
				let content = editor instanceof HTMLElement ? editor : null;
				if (!content) {
					const shape = document.querySelector(shapeSelector);
					let foreignObject: Element | null =
						shape?.querySelector("foreignObject") ?? null;
					if (!foreignObject) {
						let sibling = shape?.nextElementSibling ?? null;
						// The overlay is either a sibling of its own or inside the group
						// createFrameObject draws every overlay of a shape in.
						while (
							sibling &&
							sibling.tagName.toLowerCase() !== "foreignobject"
						) {
							const nested: Element | null = sibling.hasAttribute("data-id")
								? null
								: sibling.querySelector("foreignObject");
							sibling = nested ?? sibling.nextElementSibling;
						}
						foreignObject = sibling;
					}
					const box = foreignObject?.firstElementChild?.firstElementChild;
					content = box instanceof HTMLElement ? box : null;
				}
				if (!content) {
					return [];
				}
				// The editor and the display pad an empty last line with a <br>, which
				// draws no text.
				const parts = Array.from(content.children).filter(
					(element) => element.tagName !== "BR",
				);
				return (parts.length > 0 ? parts : [content]).map((part) => {
					const style = getComputedStyle(part);
					return {
						text: part.textContent ?? "",
						color: style.color,
						fontSize: style.fontSize,
						fontFamily: style.fontFamily,
						fontWeight: style.fontWeight,
						fontStyle: style.fontStyle,
						textDecoration: style.textDecorationLine,
						backgroundColor: style.backgroundColor,
						link: part.querySelector("a")?.getAttribute("href") ?? null,
					};
				});
			},
			{
				shapeSelector: inShownScreen(`[data-id="${objectId}"]`),
				editorSelector: inShownScreen(selectors.textEditor),
			},
		);
	}

	/** Toggle an ObjectMenu dropdown section open. */
	async openObjectMenu(sectionId: string) {
		await this.locate(selectors.objectMenuToggle(sectionId)).click();
	}

	/**
	 * Open the color picker from the selected shape's ObjectMenu and set a CSS color. Colors
	 * outside the presets can be given as hex or "transparent".
	 */
	async setColor(sectionId: ColorSectionId, cssColor: string) {
		await this.openObjectMenu(sectionId);
		// Scoped to the section: the panel being closed keeps its input until the frame
		// that processes the toggle click, and filling that one writes the color to the
		// property of the previous section.
		const input = this.locate(selectors.objectMenuColorInput(sectionId));
		await input.fill(cssColor);
		await input.press("Enter");
	}

	/**
	 * Set a color by clicking a preset swatch in the color picker.
	 *
	 * @param sectionId - Color section to open, ignored when `open` is false
	 * @param property - Style property the swatch writes, as it appears in the `set:` data-action
	 * @param value - Swatch value to click, matched exactly against the `set:` data-action
	 * @param open - Open the section first; pass false when it is already open
	 */
	async pickColorSwatch(
		sectionId: ColorSectionId,
		property: string,
		value: string,
		open = true,
	) {
		if (open) {
			await this.openObjectMenu(sectionId);
		}
		await this.locate(selectors.objectMenuSet(property, value)).click();
	}

	/**
	 * Change an ObjectMenu slider by dragging it horizontally. The section must already be open.
	 * A real pointer drag is used because the slider has to fire drag/dragEnd through the
	 * native-pointer gesture path.
	 *
	 * @param property - Style property the slider writes, as it appears in the `slider:` data-action
	 * @param dx - Screen-pixel distance from the slider's center; positive moves right, raising
	 *   the value
	 */
	async dragSliderBy(property: string, dx: number) {
		const slider = this.locate(selectors.objectMenuSlider(property));
		await expect(slider).toBeVisible();
		const box = await slider.boundingBox();
		if (!box) {
			throw new Error(`cannot read the position of slider ${property}`);
		}
		// box is in screen coordinates, and dragScreen keeps them that way.
		const startX = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await this.dragScreen({ x: startX, y }, { x: startX + dx, y }, 10);
	}

	/**
	 * Click an ObjectMenu slider track without dragging, the way a user jumps the thumb to a
	 * position. The section must already be open.
	 *
	 * @param property - Style property the slider writes, as it appears in the `slider:` data-action
	 * @param ratio - Horizontal position on the track, 0 (left end / lowest value) to 1 (right end)
	 */
	async clickSliderAt(property: string, ratio: number) {
		const slider = this.locate(selectors.objectMenuSlider(property));
		await expect(slider).toBeVisible();
		const box = await slider.boundingBox();
		if (!box) {
			throw new Error(`cannot read the position of slider ${property}`);
		}
		await this.page.mouse.click(
			box.x + box.width * ratio,
			box.y + box.height / 2,
		);
	}

	/**
	 * Focus an ObjectMenu slider and nudge it from the keyboard. The section must already be open.
	 * Each press is its own keydown/keyup pair, so presses within the history coalesce window
	 * collapse into a single undo entry, just like a held key.
	 *
	 * @param property - Style property the slider writes, as it appears in the `slider:` data-action
	 * @param key - Key name to press, e.g. "ArrowRight" / "Home" / "PageUp"
	 * @param repeat - Number of presses, defaults to 1
	 */
	async pressSliderKey(property: string, key: string, repeat = 1) {
		const slider = this.locate(selectors.objectMenuSlider(property));
		await expect(slider).toBeVisible();
		await slider.focus();
		for (let i = 0; i < repeat; i++) {
			await slider.press(key);
		}
	}

	/**
	 * Type a value into the number input beside an ObjectMenu slider and commit with Enter. The
	 * section must already be open; the input is found by its test-only data-testid hook.
	 */
	async setNumberInput(property: string, value: number) {
		const input = this.locate(`[data-testid="menu-number-input:${property}"]`);
		await input.fill(String(value));
		await input.press("Enter");
	}

	/** Set the vertical alignment of the selected shape. */
	async setVerticalAlign(value: "top" | "middle" | "bottom") {
		await this.openObjectMenu("alignment");
		await this.locate(selectors.objectMenuSet("verticalAlign", value)).click();
	}

	/**
	 * Press the ObjectMenu's Bold toggle for the selected shape, or for the picked
	 * part or the stretch being edited. It flips the weight, so a second press
	 * takes it back off.
	 */
	async pressBold() {
		await this.locate(selectors.objectMenuCommand("toggleBold")).click();
	}

	/** Set the dash style of the selected line, connector or shape border. */
	async setStrokeDashType(
		menuSectionId: "line-style" | "border-style",
		dashType: "solid" | "dashed" | "dotted",
	) {
		await this.locate(selectors.objectMenuToggle(menuSectionId)).click();
		await this.locate(
			selectors.objectMenuSet("strokeDashType", dashType),
		).click();
	}

	/**
	 * Create a connector by dragging from the selected shape's connection anchor to a point, and
	 * return the new connector's data-id. The source shape must already be selected.
	 */
	async createConnector(
		sourceAnchorId: AnchorId,
		dropPoint: { x: number; y: number },
	): Promise<string> {
		const beforeIds = new Set(
			(await this.captureObjects()).map((obj) => obj.id),
		);

		const anchor = this.locate(selectors.createAnchor(sourceAnchorId));
		await expect(anchor).toBeVisible();
		const box = await anchor.boundingBox();
		if (!box) {
			throw new Error(`cannot read the position of anchor ${sourceAnchorId}`);
		}
		// box is screen coordinates and dropPoint is content coordinates; align on screen for dragScreen.
		await this.measureOrigin();
		await this.dragScreen(
			{ x: box.x + box.width / 2, y: box.y + box.height / 2 },
			this.toScreen(dropPoint),
			12,
		);

		await expect
			.poll(
				async () =>
					(await this.captureObjects()).filter((obj) => !beforeIds.has(obj.id))
						.length,
			)
			.toBeGreaterThan(0);

		const created = (await this.captureObjects()).find(
			(obj) => !beforeIds.has(obj.id),
		);
		if (!created?.id) {
			throw new Error("cannot read the data-id of the created connector");
		}
		return created.id;
	}

	/** Right-click a point to open the canvas's own context menu. */
	async openContextMenu(point: { x: number; y: number }) {
		await this.measureOrigin();
		const screen = this.toScreen(point);
		await this.page.mouse.click(screen.x, screen.y, { button: "right" });
		await expect(this.locate(selectors.contextMenuAny).first()).toBeVisible();
	}

	/** Whether the canvas's own context menu is shown. */
	async contextMenuVisible(): Promise<boolean> {
		return (await this.locate(selectors.contextMenuAny).count()) > 0;
	}

	/** Click a context-menu command item. */
	async clickContextMenuCommand(commandId: string) {
		await this.locate(selectors.contextMenuCommand(commandId)).click();
	}

	/** Click a context-menu callback item. */
	async clickContextMenuItem(id: string) {
		await this.locate(selectors.contextMenuCallback(id)).click();
	}

	/**
	 * Drag a transform handle (the eight resize directions or rotation). The target must already
	 * be selected, and `handle` uses the same identifiers as selectors.transformControl.
	 *
	 * @param options.inspect - Runs with the button still down, like dragInspecting; the release
	 *   happens even if it throws
	 */
	async dragTransformHandle(
		handle:
			| "topLeft"
			| "topCenter"
			| "topRight"
			| "leftCenter"
			| "rightCenter"
			| "bottomLeft"
			| "bottomCenter"
			| "bottomRight"
			| "rotation",
		to: { x: number; y: number },
		{
			shift = false,
			ctrl = false,
			inspect,
		}: {
			shift?: boolean;
			ctrl?: boolean;
			inspect?: () => Promise<void>;
		} = {},
	) {
		const control = this.locate(selectors.transformControl(handle));
		await expect(control).toBeVisible();
		const box = await control.boundingBox();
		if (!box) {
			throw new Error(`cannot read the position of transform handle ${handle}`);
		}
		// The handle box is screen coordinates and `to` is content coordinates; align on screen.
		await this.measureOrigin();
		const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		const toScreen = this.toScreen(to);
		if (!shift && !ctrl && !inspect) {
			await this.dragScreen(from, toScreen, 10);
			return;
		}
		// Resizing with Shift held keeps the aspect ratio and with Ctrl held suppresses snapping
		// (the event.mods.shift / event.mods.ctrl paths). Press after mouse.down and hold until
		// the release.
		await this.page.mouse.move(from.x, from.y);
		await this.page.mouse.down();
		if (shift) {
			await this.page.keyboard.down("Shift");
		}
		if (ctrl) {
			await this.page.keyboard.down("Control");
		}
		await this.page.mouse.move(toScreen.x, toScreen.y, { steps: 10 });
		try {
			await inspect?.();
		} finally {
			await this.page.mouse.up();
			if (shift) {
				await this.page.keyboard.up("Shift");
			}
			if (ctrl) {
				await this.page.keyboard.up("Control");
			}
		}
	}

	/**
	 * Presses a keyboard command, after letting the browser render twice.
	 *
	 * A pointer action reaches the state a frame or two after Playwright's call has returned, while
	 * a key press is dispatched the instant it is asked for. A command fired straight after a click
	 * or a drag therefore runs against the state as it was before it: Delete takes the shape that
	 * was selected first, Ctrl+Z undoes the entry before the one just committed. Those frames are
	 * what a loaded CI machine loses and a local run wins, which is what made such failures
	 * reproduce on CI only.
	 *
	 * @param keys - Key expression as Playwright takes it, e.g. "Control+z" or "ArrowUp"
	 */
	private async pressCommand(keys: string) {
		await this.page.evaluate(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
				}),
		);
		await this.page.keyboard.press(keys);
	}

	/** Delete the selection with the Delete key. */
	async deleteSelection() {
		await this.pressCommand("Delete");
	}

	/** Undo (Ctrl+Z). */
	async undo() {
		await this.pressCommand("Control+z");
	}

	/** Redo (Ctrl+Shift+Z). */
	async redo() {
		await this.pressCommand("Control+Shift+z");
	}

	/** Copy the selection (Ctrl+C), which lands in the internal clipboard. */
	async copy() {
		await this.pressCommand("Control+c");
	}

	/** Cut the selection (Ctrl+X): copy plus delete. */
	async cut() {
		await this.pressCommand("Control+x");
	}

	/** Paste from the clipboard (Ctrl+V). */
	async paste() {
		await this.pressCommand("Control+v");
	}

	/** Duplicate the selection (Ctrl+D), bypassing the clipboard. */
	async duplicate() {
		await this.pressCommand("Control+d");
	}

	/** Select all (Ctrl+A). */
	async selectAll() {
		await this.pressCommand("Control+a");
	}

	/** Deselect with Escape; must not be called while editing text. */
	async pressEscape() {
		await this.pressCommand("Escape");
	}

	/** Group the selection (Ctrl+G). */
	async group() {
		await this.pressCommand("Control+g");
	}

	/** Ungroup (Ctrl+Shift+G). */
	async ungroup() {
		await this.pressCommand("Control+Shift+g");
	}

	/**
	 * Nudge the selected shapes with an arrow key.
	 *
	 * @param direction - Arrow key to press; the selection must already exist, as this asserts
	 *   nothing about it
	 * @param options.large - Hold Shift for the large step: 10px instead of 1px
	 */
	async nudge(
		direction: "up" | "down" | "left" | "right",
		{ large = false }: { large?: boolean } = {},
	) {
		const arrowKey = {
			up: "ArrowUp",
			down: "ArrowDown",
			left: "ArrowLeft",
			right: "ArrowRight",
		}[direction];
		await this.pressCommand(large ? `Shift+${arrowKey}` : arrowKey);
	}

	/** Fit everything to the view (Ctrl+0). */
	async zoomToFit() {
		await this.pressCommand("Control+0");
	}

	/** Fit the selection to the view (Ctrl+2). */
	async zoomToSelection() {
		await this.pressCommand("Control+2");
	}

	/** Zoom in from the keyboard (Ctrl+=), anchored at the viewport center. */
	async zoomIn() {
		await this.pressCommand("Control+Equal");
	}

	/** Zoom out from the keyboard (Ctrl+-), anchored at the viewport center. */
	async zoomOut() {
		await this.pressCommand("Control+Minus");
	}

	/**
	 * Run a stacking-order command from the properties sidebar's Arrange section.
	 * The sidebar is opened for the click and the chrome collapsed after it, so
	 * the canvas fills the root again when this returns and measured screen
	 * points still hold.
	 */
	async arrange(
		commandId: "bringToFront" | "bringForward" | "sendBackward" | "sendToBack",
	) {
		await this.openPropertyPanel();
		await this.locate(selectors.propertyPanelCommand(commandId)).click();
		await this.collapseSidebars();
	}

	/** DOM-order index among shapes, excluding connectors; later elements are in front in SVG. */
	async objectIndex(id: string): Promise<number> {
		return this.page.evaluate(
			({ objectSelector, previewSelector, targetId }) => {
				const objects = [
					...document.querySelectorAll(objectSelector),
					// The drag-drawing ghost carries data-kind=object but is uncommitted, so drop it.
				].filter((el) => !el.closest(previewSelector));
				return objects.findIndex(
					(el) => el.getAttribute("data-id") === targetId,
				);
			},
			{
				objectSelector: inShownScreen(selectors.object),
				previewSelector: selectors.drawingPreview,
				targetId: id,
			},
		);
	}

	/**
	 * DOM-order index across shapes and connectors; later elements are in front in SVG. Use this
	 * rather than objectIndex, which covers only [data-kind=object], when checking a connector's
	 * z-order. A connector drawn from several elements reports its first occurrence.
	 */
	async zOrderIndex(id: string): Promise<number> {
		return this.page.evaluate(
			({ objectSelector, connectorSelector, previewSelector, targetId }) =>
				[
					...document.querySelectorAll(
						`${objectSelector}, ${connectorSelector}`,
					),
				]
					// The drag-drawing ghost carries data-kind=object but is uncommitted, so drop it.
					.filter((el) => !el.closest(previewSelector))
					.findIndex((el) => el.getAttribute("data-id") === targetId),
			{
				objectSelector: inShownScreen(selectors.object),
				connectorSelector: inShownScreen(selectors.connectorPolyline),
				previewSelector: selectors.drawingPreview,
				targetId: id,
			},
		);
	}

	/** Locator for a shape by data-id. */
	objectById(id: string) {
		return this.locate(`[data-id="${id}"]`).first();
	}

	/**
	 * A connector's drawn vertices, parsed from the `points` attribute of the
	 * element carrying its data-id and shifted by the wrapper `<g>` a move drag
	 * puts around it (MovePreview). Content coordinates, which equal world
	 * coordinates at zoom 1.
	 *
	 * @param id - The connector's data-id
	 * @returns The vertices in drawing order, so the first is the source end and
	 *   the last the target end
	 * @throws When the element carries no `points` attribute, which means the id
	 *   is not a connector (or a polyline)
	 */
	async connectorPoints(id: string): Promise<Array<{ x: number; y: number }>> {
		const drawn = await this.objectById(id).evaluate((el) => {
			// Same walk as captureObjects.
			let shiftX = 0;
			let shiftY = 0;
			for (
				let ancestor = el.parentElement;
				ancestor !== null;
				ancestor = ancestor.parentElement
			) {
				const shift =
					ancestor.getAttribute("data-canvas-export") === "flatten"
						? /^translate\(([^ ,)]+)[ ,]+([^ ,)]+)\)$/.exec(
								ancestor.getAttribute("transform") ?? "",
							)
						: null;
				if (shift) {
					shiftX += Number(shift[1]);
					shiftY += Number(shift[2]);
				}
			}
			return { points: el.getAttribute("points"), shiftX, shiftY };
		});
		if (!drawn.points) {
			throw new Error(`${id} has no points attribute`);
		}
		return drawn.points
			.trim()
			.split(/\s+/)
			.map((pair) => {
				const [x, y] = pair.split(",").map(Number);
				return { x: x + drawn.shiftX, y: y + drawn.shiftY };
			});
	}

	/**
	 * A shape's drawn fill or stroke, read from computed style. Colors come from emotion CSS
	 * rather than SVG presentation attributes, so they must be verified through getComputedStyle
	 * (#38 / theme following).
	 *
	 * @returns Browser-normalized `rgb(...)` or `rgba(...)`
	 */
	async computedColor(id: string, prop: "fill" | "stroke"): Promise<string> {
		return this.objectById(id).evaluate(
			(el, p) => getComputedStyle(el).getPropertyValue(p),
			prop,
		);
	}

	/**
	 * Normalize a CSS color string to the browser's computed form, for comparison against
	 * computedColor while tests keep writing hex.
	 */
	async normalizeColor(cssColor: string): Promise<string> {
		return this.page.evaluate((color) => {
			const probe = document.createElement("span");
			probe.style.color = color;
			document.body.appendChild(probe);
			const resolved = getComputedStyle(probe).color;
			probe.remove();
			return resolved;
		}, cssColor);
	}

	/**
	 * Computed style of the TextOverlay drawn over a shape, which renders as
	 * foreignObject > div(wrapper) > div(text).
	 *
	 * A shape drawn by createFrameObject follows its element with a group holding its
	 * overlays, a bare text or a sticky follows it with the foreignObject itself, and a
	 * <g>-rooted shape may hold the foreignObject as a child of its `<g data-id>`. To cover
	 * all three, this looks among the data-id element's descendants first and falls back to
	 * its following siblings and the overlay group among them. font-size / color / font-weight / font-style / text-decoration /
	 * text-align live on the text element and vertical alignment (align-items) on the wrapper,
	 * so both are read.
	 *
	 * @returns null when there is no text, or when editing has replaced the TextOverlay.
	 *   `textDecoration` is the computed `text-decoration-line` ("none" / "underline" /
	 *   "underline line-through"), not the shorthand, which also carries style and color
	 */
	async textStyleOf(id: string): Promise<{
		fontSize: string;
		fontFamily: string;
		color: string;
		fontWeight: string;
		fontStyle: string;
		textDecoration: string;
		textAlign: string;
		verticalAlign: string;
	} | null> {
		return this.page.evaluate(
			(shapeSelector) => {
				const shape = document.querySelector(shapeSelector);
				if (!shape) {
					return null;
				}
				// Descendants first (under a <g>-rooted shape), then following siblings (the
				// rect/ellipse fragment).
				let foreignObject: Element | null =
					shape.querySelector("foreignObject");
				if (!foreignObject) {
					let sibling = shape.nextElementSibling;
					// The overlay is either a sibling of its own or inside the group
					// createFrameObject draws every overlay of a shape in.
					while (sibling && sibling.tagName.toLowerCase() !== "foreignobject") {
						const nested: Element | null = sibling.hasAttribute("data-id")
							? null
							: sibling.querySelector("foreignObject");
						sibling = nested ?? sibling.nextElementSibling;
					}
					foreignObject = sibling;
				}
				const wrapper = foreignObject?.firstElementChild as HTMLElement | null;
				const textDiv = wrapper?.firstElementChild as HTMLElement | null;
				if (!wrapper || !textDiv) {
					return null;
				}
				const textStyle = getComputedStyle(textDiv);
				return {
					fontSize: textStyle.fontSize,
					fontFamily: textStyle.fontFamily,
					color: textStyle.color,
					fontWeight: textStyle.fontWeight,
					fontStyle: textStyle.fontStyle,
					textDecoration: textStyle.textDecorationLine,
					textAlign: textStyle.textAlign,
					// As written, not as computed (see textEditorVerticalAlign).
					verticalAlign: wrapper.style.alignItems,
				};
			},
			inShownScreen(`[data-id="${id}"]`),
		);
	}

	/**
	 * Locator for a polyline's drawn element. A polyline is two elements — a transparent hit
	 * target carrying the data-id and a styled visual — so style assertions must target the
	 * visual one.
	 */
	async visualPolylineFor(id: string) {
		const points = await this.objectById(id).getAttribute("points");
		return this.locate(`polyline[points="${points}"]:not([data-kind])`);
	}

	/**
	 * The drawn color of the canvas surface, read from the main svg's computed
	 * style. A document background paints as that svg's inline background-color,
	 * so this is what a `background` write has to move; with none declared it
	 * reads whatever the theme's `canvasBg` resolves to.
	 *
	 * @returns Browser-normalized `rgb(...)` or `rgba(...)`
	 */
	async canvasSurfaceColor(): Promise<string> {
		return this.locate(`${selectors.canvasArea} svg`)
			.first()
			.evaluate((el) => getComputedStyle(el).backgroundColor);
	}

	/** The canvas pan/zoom state, as the main svg's viewBox. */
	async getViewBox(): Promise<string | null> {
		return this.page.evaluate(() => {
			const svgs = [
				...document.querySelectorAll<SVGSVGElement>("svg:not([inert] *)"),
			];
			let canvas: SVGSVGElement | null = null;
			let best = 0;
			for (const svg of svgs) {
				const rect = svg.getBoundingClientRect();
				if (rect.width * rect.height > best) {
					best = rect.width * rect.height;
					canvas = svg;
				}
			}
			return canvas?.getAttribute("viewBox") ?? null;
		});
	}

	/**
	 * {@link getViewBox}, parsed.
	 *
	 * @throws When no canvas svg is on the page
	 */
	async readViewBox(): Promise<ViewBox> {
		const [minX, minY, width, height] = parseViewBox(await this.getViewBox());
		return { minX, minY, width, height };
	}

	/**
	 * Waits until two viewBox reads {@link VIEW_SETTLE_INTERVAL_MS} apart agree,
	 * i.e. a fling has come to rest, failing after
	 * {@link VIEW_SETTLE_TIMEOUT_MS}. When nothing is moving yet it passes on
	 * the first pair of reads, so a caller expecting a fling to start lets its
	 * first frame run before calling (see `flushFrames`).
	 *
	 * @returns The viewBox the view came to rest on
	 */
	async waitForViewToSettle(): Promise<ViewBox> {
		await expect
			.poll(
				async () => {
					const first = await this.getViewBox();
					await this.page.waitForTimeout(VIEW_SETTLE_INTERVAL_MS);
					return (await this.getViewBox()) === first;
				},
				{
					timeout: VIEW_SETTLE_TIMEOUT_MS,
					message: "the view comes to rest",
				},
			)
			.toBe(true);
		return this.readViewBox();
	}
}
