import type * as CanvasModule from "@jiscribe/canvas";
import type { JSHandle, Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";
import {
	FRAME,
	loadDocWithFrame,
	NESTED_BACKGROUND,
} from "../shapes/nestedCanvasDoc";

/**
 * The imperative handle (`ref.current`), which is how every host outside this
 * repository drives a mounted canvas. Nothing it answers is readable off the
 * DOM and it exists only while a canvas is mounted, so an e2e run is the only
 * place its behaviour can be exercised at all.
 *
 * What is verified here is what the handle itself decides: the identity test
 * behind a history mark, the zoom clamp, the fallbacks that yield null, which
 * channel a connector selection lands in. Undo and redo as commands belong to
 * arrange/history.spec and are not repeated.
 *
 * The handle never crosses into node — it is React state behind closures — so
 * a spec holds it as a JSHandle and asserts on what each page-side call gives
 * back. A history mark is held the same way: it is compared by identity, and a
 * serialized copy would match no entry on the stack.
 */

/** The globals mountPluginHarness publishes for the default page. */
type HarnessWindow = {
	__canvasHandle?: CanvasModule.CanvasHandle | null;
	/** Every camera the page was handed through onViewportChange. */
	__reportedCameras?: CanvasModule.Camera[];
};

/** The live handle of the mounted canvas, for the page-side calls to run on. */
const readCanvasHandle = (
	page: Page,
): Promise<JSHandle<CanvasModule.CanvasHandle>> =>
	page.evaluateHandle(() => {
		const handle = (window as unknown as HarnessWindow).__canvasHandle;
		if (!handle) {
			throw new Error(
				"__canvasHandle is undefined (harness hook not installed)",
			);
		}
		return handle;
	});

/** Two rectangles side by side joined by a connector, the setup a connector needs. */
const drawConnectedPair = async (
	canvas: CanvasDriver,
): Promise<{ source: string; target: string; connector: string }> => {
	const target = await canvas.drawShape(
		"Rectangle",
		{ x: 700, y: 200 },
		{ x: 860, y: 300 },
	);
	// Between two draws with the same tool, so the second click on the button is
	// not read as a double click on the first (e2e/README.md, "Gotchas" 1).
	await canvas.deselect();
	// Drawn last so it is the selected shape the connector is pulled out of.
	const source = await canvas.drawShape(
		"Rectangle",
		{ x: 300, y: 200 },
		{ x: 460, y: 300 },
	);
	const connector = await canvas.createConnector("rightCenter", {
		x: 710,
		y: 250,
	});
	return { source, target, connector };
};

test.describe("canvas handle / history", () => {
	test("rolls every edit since the mark back in one call", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const kept = await canvas.drawShape(
			"Rectangle",
			{ x: 300, y: 200 },
			{ x: 460, y: 300 },
		);

		const mark = await handle.evaluateHandle((h) => h.history.mark());

		await canvas.deselect();
		await canvas.drawShape("Rectangle", { x: 560, y: 200 }, { x: 720, y: 300 });
		await canvas.deselect();
		await canvas.drawShape("Rectangle", { x: 300, y: 400 }, { x: 460, y: 500 });
		expect(await canvas.captureObjects()).toHaveLength(3);

		expect(
			await handle.evaluate((h, held) => h.history.revertTo(held), mark),
		).toBe(true);
		await expect
			.poll(async () => (await canvas.captureObjects()).map((obj) => obj.id), {
				message: "both shapes drawn after the mark are gone",
			})
			.toEqual([kept]);

		// Everything the revert undid stays redoable, one entry at a time.
		expect(await handle.evaluate((h) => h.history.canRedo())).toBe(true);
		expect(await handle.evaluate((h) => h.history.redo())).toBe(true);
		await expect
			.poll(async () => (await canvas.captureObjects()).length, {
				message: "redo brings back one of the two, not both",
			})
			.toBe(2);
	});

	test("reports a mark it is already at as reached, without undoing anything", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 460, y: 300 });

		const result = await handle.evaluate((h) => {
			const mark = h.history.mark();
			return {
				reverted: h.history.revertTo(mark),
				canRedo: h.history.canRedo(),
			};
		});

		expect(result.reverted).toBe(true);
		// The early return is not an undo, so nothing moved onto the redo stack.
		expect(result.canRedo).toBe(false);
		expect(await canvas.captureObjects()).toHaveLength(1);
	});

	test("refuses a mark undo has already passed", async ({ canvas }) => {
		const handle = await readCanvasHandle(canvas.page);
		await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 460, y: 300 });
		const mark = await handle.evaluateHandle((h) => h.history.mark());
		await canvas.deselect();
		await canvas.drawShape("Rectangle", { x: 560, y: 200 }, { x: 720, y: 300 });

		await canvas.undo();
		await expect
			.poll(async () => (await canvas.captureObjects()).length, {
				message: "the first undo lands on the marked entry",
			})
			.toBe(1);
		await canvas.undo();
		await expect
			.poll(async () => (await canvas.captureObjects()).length, {
				message: "the second undo carries past it, onto the redo stack",
			})
			.toBe(0);

		expect(
			await handle.evaluate((h, held) => h.history.revertTo(held), mark),
		).toBe(false);
		expect(await canvas.captureObjects()).toHaveLength(0);
	});

	test("gates undo and redo on there being an entry to move to", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		expect(
			await handle.evaluate((h) => ({
				canUndo: h.history.canUndo(),
				canRedo: h.history.canRedo(),
				undone: h.history.undo(),
			})),
		).toEqual({ canUndo: false, canRedo: false, undone: false });

		await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 460, y: 300 });
		expect(
			await handle.evaluate((h) => [h.history.canUndo(), h.history.canRedo()]),
		).toEqual([true, false]);

		expect(await handle.evaluate((h) => h.history.undo())).toBe(true);
		await expect
			.poll(async () => (await canvas.captureObjects()).length)
			.toBe(0);
		expect(
			await handle.evaluate((h) => [h.history.canUndo(), h.history.canRedo()]),
		).toEqual([false, true]);

		expect(await handle.evaluate((h) => h.history.redo())).toBe(true);
		await expect
			.poll(async () => (await canvas.captureObjects()).length)
			.toBe(1);
	});

	test("holds undo unavailable while a text edit is open", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 460, y: 300 });
		await canvas.typeTextAt({ x: 380, y: 250 }, "uncommitted");

		expect(
			await handle.evaluate((h) => ({
				canUndo: h.history.canUndo(),
				undone: h.history.undo(),
			})),
		).toEqual({ canUndo: false, undone: false });

		await canvas.cancelText();
		expect(await handle.evaluate((h) => h.history.canUndo())).toBe(true);
	});
});

test.describe("canvas handle / viewport", () => {
	test("clamps the zoom centerOn is given to the canvas zoom range", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);

		expect(
			await handle.evaluate((h) => ({
				tooFar: h.viewport.centerOn({ x: 0, y: 0 }, { zoom: 99 }).zoom,
				tooClose: h.viewport.centerOn({ x: 0, y: 0 }, { zoom: 0.0001 }).zoom,
			})),
		).toEqual({ tooFar: 10, tooClose: 0.1 });

		await expect
			.poll(() => handle.evaluate((h) => h.viewport.getViewport().zoom), {
				message: "the clamped zoom is the one the view ends up at",
			})
			.toBe(0.1);
	});

	test("puts the world point centerOn is given at the middle of the view", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const target = { x: 1234, y: -567 };

		await handle.evaluate(
			(h, point) => h.viewport.centerOn(point, { zoom: 2 }),
			target,
		);
		await expect
			.poll(() => handle.evaluate((h) => h.viewport.getViewport().zoom))
			.toBe(2);

		const middle = await handle.evaluate((h) => {
			const view = h.viewport.getVisibleWorldRect();
			return { x: view.x + view.width / 2, y: view.y + view.height / 2 };
		});
		expect(middle.x).toBeCloseTo(target.x, 2);
		expect(middle.y).toBeCloseTo(target.y, 2);
	});

	test("round-trips a point between world and client coordinates", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		await handle.evaluate((h) =>
			h.viewport.centerOn({ x: 200, y: 120 }, { zoom: 2.5 }),
		);
		await expect
			.poll(() => handle.evaluate((h) => h.viewport.getViewport().zoom), {
				message: "the camera is on screen before the CTM is read through it",
			})
			.toBe(2.5);

		const roundTrip = await handle.evaluate((h) => {
			const fromClient = { x: 700, y: 400 };
			const world = h.viewport.toWorld(fromClient);
			const fromWorld = { x: 260, y: 150 };
			const client = h.viewport.toClient(fromWorld);
			return {
				world,
				backToClient: world === null ? null : h.viewport.toClient(world),
				backToWorld: client === null ? null : h.viewport.toWorld(client),
				view: h.viewport.getVisibleWorldRect(),
			};
		});

		expect(roundTrip.backToClient).not.toBeNull();
		expect(roundTrip.backToClient?.x).toBeCloseTo(700, 3);
		expect(roundTrip.backToClient?.y).toBeCloseTo(400, 3);
		expect(roundTrip.backToWorld).not.toBeNull();
		expect(roundTrip.backToWorld?.x).toBeCloseTo(260, 3);
		expect(roundTrip.backToWorld?.y).toBeCloseTo(150, 3);
		// A client point over the canvas maps into what the view says it shows.
		const { world, view } = roundTrip;
		expect(world).not.toBeNull();
		expect(world!.x).toBeGreaterThan(view.x);
		expect(world!.x).toBeLessThan(view.x + view.width);
		expect(world!.y).toBeGreaterThan(view.y);
		expect(world!.y).toBeLessThan(view.y + view.height);
	});

	test("fits a selection holding nothing but a connector", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const { connector } = await drawConnectedPair(canvas);

		await handle.evaluate((h, id) => h.selection.select([id]), connector);
		await expect
			.poll(() => handle.evaluate((h) => h.selection.getSelectedIds()), {
				message: "the connector is selected before the fit is asked for",
			})
			.toEqual([connector]);

		expect(
			await handle.evaluate((h) => h.viewport.fitToSelection()),
		).not.toBeNull();

		// The connector is what the view now shows, so the fit read the connector
		// channel rather than the (empty) shape selection.
		await expect
			.poll(
				() =>
					handle.evaluate((h, id) => {
						const bounds = h.measure.visualBounds([id]);
						const view = h.viewport.getVisibleWorldRect();
						return (
							bounds !== null &&
							bounds.x >= view.x &&
							bounds.y >= view.y &&
							bounds.x + bounds.width <= view.x + view.width &&
							bounds.y + bounds.height <= view.y + view.height
						);
					}, connector),
				{ message: "the connector is inside the fitted view" },
			)
			.toBe(true);
	});

	test("returns null and leaves the view alone when there is nothing to fit", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const before = await handle.evaluate((h) => h.viewport.getViewport());

		expect(
			await handle.evaluate((h) => ({
				content: h.viewport.fitToContent(),
				selection: h.viewport.fitToSelection(),
			})),
		).toEqual({ content: null, selection: null });

		expect(await handle.evaluate((h) => h.viewport.getViewport())).toEqual(
			before,
		);
	});
});

test.describe("canvas handle / measure", () => {
	test("answers null for what it cannot measure", async ({ canvas }) => {
		const handle = await readCanvasHandle(canvas.page);
		const rect = await canvas.drawShape(
			"Rectangle",
			{ x: 300, y: 200 },
			{ x: 460, y: 300 },
		);

		expect(
			await handle.evaluate(
				(h, id) => ({
					missingBounds: h.measure.visualBounds(["no-such-id"]),
					missingSlot: h.measure.textSlot("no-such-id"),
					missingPath: h.measure.connectorPath("no-such-id"),
					// A shape is not a connector, however drawable its outline is.
					shapePath: h.measure.connectorPath(id),
					// A missing id among present ones is skipped, not fatal.
					mixedBounds: h.measure.visualBounds([id, "no-such-id"]) !== null,
				}),
				rect,
			),
		).toEqual({
			missingBounds: null,
			missingSlot: null,
			missingPath: null,
			shapePath: null,
			mixedBounds: true,
		});
	});

	test("measures the first text slot when none is named", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const rect = await canvas.drawShape(
			"Rectangle",
			{ x: 300, y: 200 },
			{ x: 460, y: 300 },
		);
		await canvas.typeTextAt({ x: 380, y: 250 }, "one two three four five");
		await canvas.commitText();

		const measured = await handle.evaluate((h, id) => {
			const fallback = h.measure.textSlot(id);
			return fallback === null
				? null
				: {
						fallback,
						named: h.measure.textSlot(id, fallback.textSlotId),
						unknown: h.measure.textSlot(id, "no-such-slot"),
					};
		}, rect);

		expect(measured).not.toBeNull();
		expect(measured!.named).toEqual(measured!.fallback);
		expect(measured!.unknown).toBeNull();
		expect(measured!.fallback.lineCount).toBeGreaterThanOrEqual(1);
		expect(measured!.fallback.textSize.width).toBeGreaterThan(0);
		expect(measured!.fallback.regionSize.width).toBeGreaterThan(0);
	});

	test("widens what counts as a hit on a connector by the tolerance", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const { connector } = await drawConnectedPair(canvas);

		const probe = await handle.evaluate((h, id) => {
			const path = h.measure.connectorPath(id);
			if (path === null || path.length < 2) {
				return null;
			}
			// Perpendicular to the first segment, so the offset point leaves the
			// route whichever way the router bent it.
			const [start, next] = path;
			const length = Math.hypot(next.x - start.x, next.y - start.y);
			const onPath = {
				x: (start.x + next.x) / 2,
				y: (start.y + next.y) / 2,
			};
			const beside = {
				x: onPath.x - ((next.y - start.y) / length) * 12,
				y: onPath.y + ((next.x - start.x) / length) * 12,
			};
			return {
				onPath: h.measure.hitTest(onPath),
				besideDefault: h.measure.hitTest(beside),
				besideWide: h.measure.hitTest(beside, { tolerance: 24 }),
			};
		}, connector);

		expect(probe, "the connector resolves to a drawn path").not.toBeNull();
		expect(probe!.onPath).toContain(connector);
		expect(probe!.besideDefault).not.toContain(connector);
		expect(probe!.besideWide).toContain(connector);
	});

	test("reports overlapping shapes and hit-tests them front-most first", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const back = await canvas.drawShape(
			"Rectangle",
			{ x: 300, y: 200 },
			{ x: 500, y: 340 },
		);
		await canvas.deselect();
		const front = await canvas.drawShape(
			"Rectangle",
			{ x: 420, y: 260 },
			{ x: 620, y: 400 },
		);
		await canvas.deselect();
		const apart = await canvas.drawShape(
			"Rectangle",
			{ x: 800, y: 200 },
			{ x: 900, y: 280 },
		);

		const result = await handle.evaluate(
			(h, ids) => {
				const overlaps = h.measure.findOverlaps();
				const shared = overlaps[0]?.overlap ?? null;
				return {
					pairs: overlaps.map((overlap) => [...overlap.ids].sort()),
					covers: overlaps.map((overlap) => overlap.covers),
					shared,
					hit:
						shared === null
							? []
							: h.measure.hitTest({
									x: shared.x + shared.width / 2,
									y: shared.y + shared.height / 2,
								}),
					apartOnly: h.measure.findOverlaps([ids.back, ids.apart]),
				};
			},
			{ back, front, apart },
		);

		expect(result.pairs).toEqual([[back, front].sort()]);
		// Neither box contains the other, so the overlap is partial.
		expect(result.covers).toEqual([null]);
		expect(result.shared?.width).toBeGreaterThan(0);
		expect(result.shared?.height).toBeGreaterThan(0);
		expect(result.hit[0]).toBe(front);
		expect(result.apartOnly).toEqual([]);
	});
});

test.describe("canvas handle / export", () => {
	test("builds an SVG document out of what is drawn", async ({ canvas }) => {
		const handle = await readCanvasHandle(canvas.page);
		await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 460, y: 300 });

		const exported = await handle.evaluate(async (h) => {
			const text = await h.export.toSvgString();
			if (text === null) {
				return null;
			}
			const root = new DOMParser().parseFromString(
				text,
				"image/svg+xml",
			).documentElement;
			return {
				rootTag: root.tagName,
				viewBox: root.getAttribute("viewBox"),
				rectCount: root.getElementsByTagName("rect").length,
			};
		});

		expect(
			exported,
			"a mounted canvas exports rather than yielding null",
		).not.toBeNull();
		expect(exported!.rootTag).toBe("svg");
		expect(exported!.viewBox).not.toBeNull();
		expect(exported!.rectCount).toBeGreaterThan(0);
	});

	test("captures the visible world when an empty canvas has no content to measure", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);

		// The image is not brought back: only the frame of reference it came with,
		// which is what turns a position in the image into a world coordinate.
		const capture = await handle.evaluate(async (h) => {
			const result = await h.export.capturePng();
			return result === null
				? null
				: {
						region: result.region,
						visible: h.viewport.getVisibleWorldRect(),
						pixelWidth: result.pixelWidth,
						pixelHeight: result.pixelHeight,
						blobType: result.blob.type,
						blobSize: result.blob.size,
					};
		});

		expect(
			capture,
			"a mounted canvas captures rather than yielding null",
		).not.toBeNull();
		expect(capture!.region).toEqual(capture!.visible);
		expect(capture!.blobType).toBe("image/png");
		expect(capture!.blobSize).toBeGreaterThan(0);
		expect(capture!.pixelWidth).toBeGreaterThan(0);
		expect(capture!.pixelHeight).toBeGreaterThan(0);
	});

	test("rejects an { ids } region none of whose ids draws anything", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 460, y: 300 });

		const message = await handle.evaluate((h) =>
			h.export.capturePng({ region: { ids: ["no-such-id"] } }).then(
				() => null,
				(error: unknown) =>
					error instanceof Error ? error.message : String(error),
			),
		);

		expect(message).toContain('nothing to export at ids ["no-such-id"]');
	});
});

test.describe("canvas handle / selection", () => {
	test("round-trips ids through select and getSelectedIds", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const first = await canvas.drawShape(
			"Rectangle",
			{ x: 300, y: 200 },
			{ x: 460, y: 300 },
		);
		await canvas.deselect();
		const second = await canvas.drawShape(
			"Rectangle",
			{ x: 560, y: 200 },
			{ x: 720, y: 300 },
		);

		expect(
			await handle.evaluate(
				(h, ids) => h.selection.select(ids),
				[first, second],
			),
		).toEqual({
			selectedIds: [first, second],
			ignoredIds: [],
		});
		await expect
			.poll(() => handle.evaluate((h) => h.selection.getSelectedIds()))
			.toEqual([first, second]);

		await handle.evaluate((h) => h.selection.select([]));
		await expect
			.poll(() => handle.evaluate((h) => h.selection.getSelectedIds()), {
				message: "an empty list clears the selection",
			})
			.toEqual([]);
	});

	test("drops the ids it cannot select and names them", async ({ canvas }) => {
		const handle = await readCanvasHandle(canvas.page);
		const { source, connector } = await drawConnectedPair(canvas);

		expect(
			await handle.evaluate(
				(h, id) => h.selection.select([id, "no-such-id"]),
				source,
			),
		).toEqual({
			selectedIds: [source],
			ignoredIds: ["no-such-id"],
		});

		// A connector is selectable on its own and no other way.
		expect(
			await handle.evaluate(
				(h, ids) => h.selection.select(ids),
				[source, connector],
			),
		).toEqual({
			selectedIds: [source],
			ignoredIds: [connector],
		});
		await expect
			.poll(() => handle.evaluate((h) => h.selection.getSelectedIds()))
			.toEqual([source]);

		expect(
			await handle.evaluate((h, id) => h.selection.select([id]), connector),
		).toEqual({
			selectedIds: [connector],
			ignoredIds: [],
		});
		await expect
			.poll(() => handle.evaluate((h) => h.selection.getSelectedIds()), {
				message: "a lone connector is read back out like any other selection",
			})
			.toEqual([connector]);
	});
});

test.describe("canvas handle / interaction", () => {
	test("reports the canvas busy while a drag is under way", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		await canvas.drawShape("Rectangle", { x: 300, y: 200 }, { x: 460, y: 300 });
		expect(
			await handle.evaluate((h) => h.interaction.getStatus()),
		).toMatchObject({ drag: null, isBusy: false, editingTextId: null });

		await canvas.dragInspecting(
			{ x: 380, y: 250 },
			{ x: 520, y: 340 },
			async () => {
				const status = await handle.evaluate((h) => h.interaction.getStatus());
				expect(status.drag).not.toBeNull();
				expect(status.isBusy).toBe(true);
			},
		);

		await expect
			.poll(() => handle.evaluate((h) => h.interaction.getStatus().isBusy), {
				message: "releasing the drag ends the busy state",
			})
			.toBe(false);
	});

	test("counts an open text editor as busy and an armed tool as not", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const rect = await canvas.drawShape(
			"Rectangle",
			{ x: 300, y: 200 },
			{ x: 460, y: 300 },
		);

		await canvas.typeTextAt({ x: 380, y: 250 }, "uncommitted");
		expect(
			await handle.evaluate((h) => h.interaction.getStatus()),
		).toMatchObject({ editingTextId: rect, isBusy: true });
		await canvas.cancelText();

		// An armed tool waits for the user indefinitely, so it is deliberately
		// left out of isBusy — a host blocking on it would never write.
		await canvas.page.click(selectors.toolButton("Ellipse"));
		await expect.poll(() => canvas.isDrawingMode()).toBe(true);
		expect(
			await handle.evaluate((h) => h.interaction.getStatus()),
		).toMatchObject({
			drawingShapeType: "ellipse",
			isDrawingPath: false,
			drag: null,
			isBusy: false,
		});
	});

	test("counts a path being placed vertex by vertex as busy until it is finished", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		await canvas.page.click(selectors.toolButton("Polyline"));
		await expect.poll(() => canvas.isDrawingMode()).toBe(true);
		expect(
			await handle.evaluate((h) => h.interaction.getStatus()),
		).toMatchObject({
			drawingShapeType: "polyline",
			isDrawingPath: false,
			isBusy: false,
		});

		// The vertices live only in the canvas until the path is finished, and
		// an external write would discard them.
		await canvas.clickAt({ x: 300, y: 300 });
		await expect
			.poll(() => handle.evaluate((h) => h.interaction.getStatus()))
			.toMatchObject({ isDrawingPath: true, drag: null, isBusy: true });

		await canvas.clickAt({ x: 500, y: 320 });
		await canvas.page.keyboard.press("Enter");
		await expect
			.poll(() => handle.evaluate((h) => h.interaction.getStatus()), {
				message: "finishing the path ends the busy state",
			})
			.toMatchObject({
				drawingShapeType: null,
				isDrawingPath: false,
				isBusy: false,
			});
	});
});

/**
 * What the handle and the callbacks answer while the user edits the document of a
 * `canvas` object in place: everything is about that document, but what is about
 * the file.
 */
test.describe("canvas handle / inside a canvas object", () => {
	const PAGE_BACKGROUND = "#fff4e0";

	/**
	 * A file with something of everything the drawing inside is unlike the one
	 * outside in: a connector to the frame, a label that blends into the panel
	 * under it and is too small to be drawn on screen, as is inner-b's text, an
	 * image, and a shape far off screen.
	 */
	const fileDoc = (nestedBackground?: string) => ({
		version: 1,
		background: PAGE_BACKGROUND,
		meta: { name: "The whole file" },
		root: [
			{
				id: "panel",
				type: "panel",
				x: 80,
				y: 400,
				width: 460,
				height: 160,
				fill: "#204060",
			},
			{ id: "left", type: "rect", x: 100, y: 440, width: 80, height: 60 },
			{
				id: "right",
				type: "rect",
				x: 440,
				y: 440,
				width: 80,
				height: 60,
			},
			{
				id: "labelled",
				type: "connector",
				points: [],
				label: { text: "queue", fontSize: 3 },
				source: {
					owner: { id: "left" },
					anchor: { kind: "connectPoint", id: "rightCenter" },
				},
				target: {
					owner: { id: "right" },
					anchor: { kind: "connectPoint", id: "leftCenter" },
				},
			},
			{
				id: "frame",
				type: "canvas",
				...FRAME,
				doc: {
					version: 1,
					...(nestedBackground === undefined
						? {}
						: { background: nestedBackground }),
					root: [
						{
							id: "inner-a",
							type: "rect",
							x: 0,
							y: 0,
							width: 160,
							height: 100,
							fill: "#ff0000",
							text: "Inner",
						},
						{
							id: "inner-b",
							type: "rect",
							x: 240,
							y: 140,
							width: 160,
							height: 100,
							text: "Small",
							fontSize: 6,
						},
					],
				},
			},
			{
				id: "to-frame",
				type: "connector",
				points: [],
				source: {
					owner: { id: "right" },
					anchor: { kind: "connectPoint", id: "topCenter" },
				},
				target: {
					owner: { id: "frame" },
					anchor: { kind: "connectPoint", id: "rightCenter" },
				},
			},
			{
				id: "picture",
				type: "image",
				x: 420,
				y: 120,
				width: 80,
				height: 60,
				src: "ok.png",
			},
			{ id: "far-off", type: "rect", x: 6000, y: 0, width: 80, height: 60 },
		],
	});

	/** In the frame, on neither of its rects. */
	const IN_FRAME = { x: FRAME.x + 20, y: FRAME.y + 100 };
	/** On inner-a, clear of its text; the document is drawn at half its size. */
	const ON_INNER_A = { x: FRAME.x + 20, y: FRAME.y + 40 };

	const enter = async (
		canvas: CanvasDriver,
		nestedBackground?: string,
	): Promise<void> => {
		await loadDocWithFrame(canvas, fileDoc(nestedBackground));
		await expect(canvas.page.locator("image").first()).toBeAttached();
		await canvas.doubleClickAt(IN_FRAME);
		await expect(canvas.page.locator(selectors.outerDocument)).toHaveCount(1);
	};

	const leave = async (canvas: CanvasDriver): Promise<void> => {
		await canvas.page.locator(selectors.toolbarCommand("leaveCanvas")).click();
		await expect(canvas.page.locator(selectors.outerDocument)).toHaveCount(0);
	};

	/** The fill of the background an SVG export lays under everything. */
	const exportedBackground = (svgText: string): string | null =>
		/<rect [^>]*fill="([^"]*)"/.exec(svgText)?.[1] ?? null;

	test("names the canvas object in the status, without counting being inside as busy", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const readStatus = () => handle.evaluate((h) => h.interaction.getStatus());
		await loadDocWithFrame(canvas, fileDoc());
		expect(await readStatus()).toMatchObject({ enteredCanvasId: null });

		await enter(canvas);
		expect(await readStatus()).toMatchObject({
			enteredCanvasId: "frame",
			isBusy: false,
		});

		await leave(canvas);
		expect(await readStatus()).toMatchObject({ enteredCanvasId: null });
	});

	test("reports no camera from inside, and the file's own once on leaving", async ({
		canvas,
	}) => {
		const handle = await readCanvasHandle(canvas.page);
		const readReported = () =>
			canvas.page.evaluate(
				() => (window as unknown as HarnessWindow).__reportedCameras ?? [],
			);
		const clearReported = () =>
			canvas.page.evaluate(() => {
				(window as unknown as HarnessWindow).__reportedCameras = [];
			});
		await loadDocWithFrame(canvas, fileDoc());
		await handle.evaluate((h) =>
			h.viewport.setViewport({ minX: -10, minY: 0, zoom: 1 }),
		);
		await expect.poll(readReported).toContainEqual({
			minX: -10,
			minY: 0,
			zoom: 1,
		});

		await handle.evaluate((h) =>
			h.viewport.setViewport({ minX: 0, minY: 0, zoom: 1 }),
		);
		await enter(canvas);
		await clearReported();
		const innerCamera = await handle.evaluate((h) =>
			h.viewport.fitToContent({ padding: 200 }),
		);
		await expect
			.poll(() => handle.evaluate((h) => h.viewport.getViewport()))
			.toMatchObject(innerCamera!);
		expect(await readReported()).toEqual([]);

		await leave(canvas);
		const { minX, minY, zoom } = await handle.evaluate((h) =>
			h.viewport.getViewport(),
		);
		expect(zoom).not.toBe(1);
		expect(await readReported()).toEqual([{ minX, minY, zoom }]);
	});

	test("exports the nested document on its own background, and on the page's where it has none", async ({
		canvas,
	}) => {
		await enter(canvas, NESTED_BACKGROUND);
		const onItsOwn = await canvas.exportedSvgText();
		expect(exportedBackground(onItsOwn)).toBe(NESTED_BACKGROUND);
		expect(onItsOwn).toContain('data-id="inner-a"');
		expect(onItsOwn).not.toContain('data-id="panel"');

		await leave(canvas);
		await enter(canvas);
		expect(exportedBackground(await canvas.exportedSvgText())).toBe(
			"rgb(255, 244, 224)",
		);
	});

	/** An SVG export's text, with the clip path ids React generates per mount named by their order. */
	const withStableIds = (svgText: string): string => {
		const stableIds = new Map<string, string>();
		return svgText.replace(/nestedCanvas-[^")]+/g, (generatedId) => {
			const stableId =
				stableIds.get(generatedId) ?? `nestedCanvas-${stableIds.size}`;
			stableIds.set(generatedId, stableId);
			return stableId;
		});
	};

	const WHOLE_FILE_REGIONS: CanvasModule.CanvasExportRegion[] = [
		"content",
		{ ids: ["panel", "left", "right", "labelled"], isolate: true },
		{ ids: ["far-off"] },
	];

	/** Every region's whole-file SVG text, and the size and region of its PNG. */
	const exportWholeFile = async (page: Page) => {
		const handle = await readCanvasHandle(page);
		const exports = await handle.evaluate(async (h, regions) => {
			const exported = [];
			for (const region of regions) {
				const svgText = await h.export.toSvgString({ wholeFile: true, region });
				const capture = await h.export.capturePng({ wholeFile: true, region });
				if (svgText === null || capture === null) {
					throw new Error("the canvas is not mounted");
				}
				exported.push({
					svgText,
					png: {
						region: capture.region,
						pixelWidth: capture.pixelWidth,
						pixelHeight: capture.pixelHeight,
					},
				});
			}
			return exported;
		}, WHOLE_FILE_REGIONS);
		return exports.map(({ svgText, png }) => ({
			svgText: withStableIds(svgText),
			png,
		}));
	};

	test("exports the whole file from inside exactly as from outside", async ({
		canvas,
	}) => {
		await enter(canvas, NESTED_BACKGROUND);
		await canvas.drag(ON_INNER_A, {
			x: ON_INNER_A.x + 40,
			y: ON_INNER_A.y + 30,
		});
		// The export leaves a drag still under way out, so wait for the drop
		const handle = await readCanvasHandle(canvas.page);
		await expect
			.poll(() => handle.evaluate((h) => h.history.canUndo()))
			.toBe(true);

		const fromInside = await exportWholeFile(canvas.page);
		await leave(canvas);
		const fromOutside = await exportWholeFile(canvas.page);

		expect(fromInside).toEqual(fromOutside);

		// What makes the two hard to get equal is in the picture
		const [whole, isolated, farOff] = fromInside;
		expect(whole!.svgText).toContain("<title>The whole file</title>");
		for (const drawn of [
			">queue</tspan>",
			">Small</tspan>",
			'data-id="to-frame"',
			'data-id="far-off"',
			// Where the drag took it: twice as far as on screen, the frame's scale being half
			'data-id="inner-a" transform="matrix(1, 0, 0, 1, 160, 110)"',
			"data:image/png;base64,",
		]) {
			expect(whole!.svgText).toContain(drawn);
		}
		// The panel, and the box of the label blending into it
		expect(isolated!.svgText.match(/fill: rgb\(32, 64, 96\)/g)).toHaveLength(2);
		expect(isolated!.svgText).not.toContain('data-id="to-frame"');
		expect(farOff!.png.region.x).toBeLessThanOrEqual(6000);
		expect(farOff!.png.region.x).toBeGreaterThan(5000);
	});

	test("leaves the live drawing and an open text edit alone while the whole file is exported", async ({
		canvas,
	}) => {
		await enter(canvas, NESTED_BACKGROUND);
		await canvas.typeTextAt(ON_INNER_A, " typed");
		const handle = await readCanvasHandle(canvas.page);

		const { svgText, liveMutationCount, areChildrenUnchanged } =
			await handle.evaluate(async (h) => {
				const liveSvg = document
					.querySelector('[data-kind="object"]')!
					.closest("svg")!;
				const container = liveSvg.parentElement!;
				const childrenBefore = [...container.children];
				const liveMutations: MutationRecord[] = [];
				const observer = new MutationObserver((records) => {
					liveMutations.push(...records);
				});
				observer.observe(liveSvg, {
					subtree: true,
					childList: true,
					attributes: true,
					characterData: true,
				});
				const text = await h.export.toSvgString({ wholeFile: true });
				liveMutations.push(...observer.takeRecords());
				observer.disconnect();
				const childrenAfter = [...container.children];
				return {
					svgText: text,
					liveMutationCount: liveMutations.length,
					areChildrenUnchanged:
						childrenAfter.length === childrenBefore.length &&
						childrenAfter.every(
							(child, index) => child === childrenBefore[index],
						),
				};
			});

		expect(liveMutationCount).toBe(0);
		expect(areChildrenUnchanged).toBe(true);
		expect(await canvas.isTextEditorFocused()).toBe(true);
		expect(await canvas.textEditorText()).toContain("typed");
		expect(svgText).toContain("Inner");
		expect(svgText).not.toContain("typed");
	});
});
