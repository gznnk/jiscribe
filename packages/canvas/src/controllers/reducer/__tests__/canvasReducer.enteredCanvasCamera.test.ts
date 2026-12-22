import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { applyActions, command } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import {
	LEAVE,
	TEST_VIEWPORT,
	docOf,
	enter,
	frameDoc,
	innerDoc,
	insideFrame,
	nudge,
	openedOn,
	outerDoc,
	savedDoc,
	select,
	syncOf,
} from "./support/nestedCanvas";
import type { NestedCanvasState } from "../../../states/objects/primitives/canvas/NestedCanvasState";
import type { Camera, CanvasControllerState } from "../../CanvasTypes";
import type { ClipboardData } from "../../commands/selection/ClipboardData";
import { ZoomInCommand } from "../../commands/view/ZoomInCommand";
import { ZoomOutCommand } from "../../commands/view/ZoomOutCommand";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { ZOOM } from "../../utils/camera/zoom";
import { calcContentBounds } from "../../utils/extent/calcContentBounds";
import type { CanvasAction } from "../CanvasActions";

/**
 * The camera inside a canvas object: how far it zooms and scrolls, and what a
 * paste is refused for there.
 */

const registries = createTestRegistries();

/** A wheel event over the canvas background, at the viewport's corner. */
const wheel = (
	deltaX: number,
	deltaY: number,
	isZoom = false,
): CanvasAction => ({
	type: "GESTURE",
	gesture: {
		type: "wheel",
		button: 0,
		targetKind: "canvas",
		targetId: "canvas",
		start: { x: 0, y: 0 },
		last: { x: 0, y: 0 },
		delta: { x: 0, y: 0 },
		clientStart: { x: 0, y: 0 },
		clientLast: { x: 0, y: 0 },
		clientDelta: { x: 0, y: 0 },
		mods: { shift: false, alt: false, ctrl: isZoom, meta: false },
		scrollDelta: { deltaX, deltaY },
	} as unknown as Extract<CanvasAction, { type: "GESTURE" }>["gesture"],
	gestureHandling: "greedy",
});

const ZOOM_OUT_STEP = wheel(0, 1, true);
const ZOOM_IN_STEP = wheel(0, -1, true);

const times = (count: number, action: CanvasAction): CanvasAction[] =>
	Array.from({ length: count }, () => action);

const setCamera = (camera: Camera): CanvasAction => ({
	type: "SET_CAMERA",
	camera,
});

const scaleOf = (state: CanvasControllerState): number => {
	if (state.enteredCanvas === null) {
		throw new Error("expected to be inside a canvas");
	}
	return state.enteredCanvas.fit.scale;
};

/** Inside frame-1, looked at from (0, 0) at `zoom`. */
const insideAtZoom = (zoom: number): CanvasControllerState =>
	applyActions(insideFrame(), [setCamera({ minX: 0, minY: 0, zoom })]);

describe("canvasReducer (integration)", () => {
	describe("zooming inside a canvas object", () => {
		it("steps out past the lowest stop to where the outer document is at its minimum, and no further", () => {
			const lowest = insideAtZoom(ZOOM.MIN);
			const scale = scaleOf(lowest);
			expect(scale).toBeLessThan(1);

			const steppedOut = applyActions(lowest, [command("zoomOut")]);

			expect(steppedOut.viewport.zoom).toBe(ZOOM.MIN * scale);
			expect(ZoomOutCommand.canExecute(steppedOut, registries)).toBe(false);
			expect(applyActions(steppedOut, [command("zoomOut")]).viewport.zoom).toBe(
				ZOOM.MIN * scale,
			);
		});

		it("steps out of a zoom below every stop without zooming in", () => {
			const between = insideAtZoom(0.05);
			const { zoom } = applyActions(between, [command("zoomOut")]).viewport;
			expect(zoom).toBe(ZOOM.MIN * scaleOf(between));
			expect(zoom).toBeLessThan(0.05);
		});

		it("lands on the very stops the outer document has", () => {
			const state = insideAtZoom(0.9);
			expect(applyActions(state, [command("zoomIn")]).viewport.zoom).toBe(1);
			expect(
				applyActions(state, [command("zoomOut"), command("zoomOut")]).viewport
					.zoom,
			).toBe(0.5);
		});

		it("holds a wheel zoom between the ends of the inside range", () => {
			const state = insideAtZoom(1);

			const zoomedOut = applyActions(state, times(80, ZOOM_OUT_STEP));
			expect(zoomedOut.viewport.zoom).toBe(ZOOM.MIN * scaleOf(state));

			const zoomedIn = applyActions(state, times(80, ZOOM_IN_STEP));
			expect(zoomedIn.viewport.zoom).toBe(ZOOM.MAX);
			expect(ZoomInCommand.canExecute(zoomedIn, registries)).toBe(false);
		});

		it("still changes the zoom by a wheel step at a very small scale", () => {
			const inside = insideFrame(
				docOf(
					frameDoc("frame-1", innerDoc(), {
						x: 200,
						y: 100,
						width: 0.02,
						height: 0.01,
					}),
				),
			);
			expect(inside.viewport.zoom).toBeLessThan(0.0001);

			const { viewport } = applyActions(inside, [ZOOM_IN_STEP]);

			expect(viewport.zoom / inside.viewport.zoom).toBeCloseTo(
				ZOOM.IN_FACTOR,
				3,
			);
		});

		it("rounds a wheel step to what it would be rounded to outside", () => {
			const outside = openedOn(outerDoc());
			const zoomedOutside = applyActions(outside, times(5, ZOOM_IN_STEP));
			const inside = applyActions(outside, [enter()]);
			const zoomedInside = applyActions(inside, times(5, ZOOM_IN_STEP));
			expect(zoomedInside.viewport.zoom / scaleOf(inside)).toBeCloseTo(
				zoomedOutside.viewport.zoom,
				10,
			);
		});

		it("fits no smaller than the inside range and no larger than it needs", () => {
			// 40,000 across needs a zoom of about 0.0276, below what the outer
			// document itself may be shown at.
			const inside = insideFrame(
				docOf(
					frameDoc(
						"frame-1",
						docOf(rectDoc("a", 0, 0), rectDoc("b", 39990, 0)),
					),
				),
			);
			const fittedZoom = (1200 - 2 * 48) / 40000;
			for (const actions of [
				[command("zoomToFit")],
				[select("a", "b"), command("zoomToSelection")],
			]) {
				const { zoom } = applyActions(inside, actions).viewport;
				expect(zoom).toBeLessThan(ZOOM.MIN);
				expect(Math.abs(zoom - fittedZoom)).toBeLessThan(
					scaleOf(inside) / 10 ** ZOOM.PRECISION,
				);
			}
		});

		it("leaves at the outer minimum from the inside one, and at the outer maximum from past it", () => {
			const state = insideAtZoom(1);
			const leftZoomedOut = applyActions(state, [
				...times(80, ZOOM_OUT_STEP),
				LEAVE,
			]);
			expect(leftZoomedOut.viewport.zoom).toBeCloseTo(ZOOM.MIN, 12);
			const leftZoomedIn = applyActions(state, [
				...times(80, ZOOM_IN_STEP),
				LEAVE,
			]);
			expect(leftZoomedIn.viewport.zoom).toBe(ZOOM.MAX);
		});
	});

	describe("the scroll wall inside a canvas object", () => {
		/** outerDoc() walled in to its own content. */
		const walledDoc = (...root: unknown[]): CanvasDoc => ({
			...(root.length > 0 ? docOf(...root) : outerDoc()),
			view: { scroll: "content", padding: { left: 20, right: 30 } },
		});

		/** Shows 120 x 80 of the outer document, inside its content. */
		const CLOSE_VIEWPORT = { ...TEST_VIEWPORT, minX: 220, minY: 60, zoom: 10 };

		const FAR = 1e6;

		it("reaches just what could be reached outside", () => {
			const outside = openedOn(walledDoc(), { viewport: CLOSE_VIEWPORT });
			for (const scroll of [wheel(FAR, FAR), wheel(-FAR, -FAR)]) {
				const reachedOutside = applyActions(outside, [scroll]).viewport;
				const reachedInside = applyActions(outside, [enter(), scroll, LEAVE]);
				// Each rounds to a tenth of its own unit.
				expect(
					Math.abs(reachedInside.viewport.minX - reachedOutside.minX),
				).toBeLessThan(0.11);
				expect(
					Math.abs(reachedInside.viewport.minY - reachedOutside.minY),
				).toBeLessThan(0.11);
			}
		});

		it("reaches nested content lying past the outer wall", () => {
			const inside = applyActions(
				openedOn(walledDoc(), { viewport: CLOSE_VIEWPORT }),
				[enter(), select("inner-2")],
			);
			const moved = applyActions(inside, [
				{
					type: "TRANSFORM_PROPERTY_UPDATE",
					property: "x",
					value: 5000,
					commit: true,
				},
				wheel(FAR, 0),
			]);
			const contentBounds = calcContentBounds(moved.objects, registries);
			expect(contentBounds?.right).toBeGreaterThan(4990);
			const { minX, width, zoom } = moved.viewport;
			expect(minX + width / zoom).toBeCloseTo(contentBounds?.right ?? 0, 0);
		});

		it("stays unwalled when only the nested document asks for a wall", () => {
			const inside = insideFrame(
				docOf(
					rectDoc("outer-1", 0, 0),
					frameDoc("frame-1", { ...innerDoc(), view: { scroll: "content" } }),
				),
			);
			const { viewport } = applyActions(inside, [wheel(FAR, 0)]);
			expect(viewport.minX).toBeGreaterThan(FAR);
		});

		it("follows a sync that replaces the outer document", () => {
			const inside = applyActions(
				openedOn(walledDoc(), { viewport: CLOSE_VIEWPORT }),
				[enter(), wheel(-FAR, 0)],
			);
			const file = savedDoc(inside);
			const widenedFile = {
				...file,
				root: file.root.map((object) =>
					object.id === "outer-1" ? { ...object, x: -1000 } : object,
				),
			} as CanvasDoc;

			const scrolled = applyActions(inside, [
				syncOf(inside, widenedFile),
				wheel(-FAR, 0),
				LEAVE,
			]);

			// The new leftmost object, and the padding of 20 past it.
			expect(Math.abs(scrolled.viewport.minX - -1020)).toBeLessThan(0.1);
		});

		it("follows an undo that changes the outer document alone", () => {
			const movedFar = applyActions(
				openedOn(walledDoc(), { viewport: CLOSE_VIEWPORT }),
				[
					select("outer-1"),
					{
						type: "TRANSFORM_PROPERTY_UPDATE",
						property: "x",
						value: -1000,
						commit: true,
					},
				],
			);
			const inside = applyActions(movedFar, [
				setCamera(CLOSE_VIEWPORT),
				enter(),
				wheel(-FAR, 0),
			]);
			const undone = applyActions(inside, [command("undo")]);
			// Nothing the wall was measured from changed but the outer document.
			expect(undone.objects).toBe(inside.objects);
			expect(undone.enteredCanvas?.outer).not.toBe(inside.enteredCanvas?.outer);

			const back = applyActions(undone, [
				setCamera(applyActions(movedFar, [enter()]).viewport),
				wheel(-FAR, 0),
				LEAVE,
			]);
			expect(back.viewport.minX).toBeGreaterThan(-21);
		});

		describe("stopping a reveal", () => {
			const HOST_WALL = { mode: "content", padding: 0 } as const;

			/**
			 * Inside frame-1 with a host wall flush with the content. The nested
			 * content ends at 410, the outer document's well past it.
			 */
			const insideFlushWall = (camera: Camera): CanvasControllerState => {
				const outside = openedOn(outerDoc());
				return applyActions(
					{
						...outside,
						scrollLimit: { ...outside.scrollLimit, hostConfig: HOST_WALL },
					},
					[enter(), setCamera(camera)],
				);
			};

			/** Where minX ends up to show the selection with its whole margin. */
			const revealedMinXOf = (state: CanvasControllerState): number => {
				const [id] = state.selection.objectIds;
				const { cx, width } = state.objects[id] as unknown as {
					cx: number;
					width: number;
				};
				const { zoom, width: viewWidth } = state.viewport;
				return cx + width / 2 + 48 / zoom - viewWidth / zoom;
			};

			it.each([
				[
					"Duplicate",
					(state: CanvasControllerState) =>
						applyActions(state, [command("duplicate")]),
				],
				[
					"a repeated paste",
					(state: CanvasControllerState) => {
						const paste: CanvasAction = {
							type: "PASTE",
							data: clipboardOf(state, "inner-2"),
						};
						// The first lands in the middle of the view; each later one a step on.
						return applyActions(state, times(8, paste));
					},
				],
				[
					"undo",
					(state: CanvasControllerState) =>
						applyActions(state, [
							...nudge("inner-2"),
							setCamera({ minX: 0, minY: 190, zoom: 10 }),
							command("undo"),
						]),
				],
			])("%s keeps its margin past the nested content", (_, run) => {
				// 120 x 80 shown, inner-2 at its right edge.
				const state = applyActions(
					insideFlushWall({ minX: 291, minY: 190, zoom: 10 }),
					[select("inner-2")],
				);
				const revealed = run(state);
				expect(revealed.viewport.minX).not.toBe(state.viewport.minX);
				expect(revealed.viewport.minX).toBeCloseTo(revealedMinXOf(revealed), 1);
			});
		});
	});

	describe("pasting inside a canvas object", () => {
		const outside = openedOn(outerDoc());
		const withFrame = clipboardOf(outside, "frame-2");
		const contextMenuPosition = { clientX: 1, clientY: 2 };

		it("refuses a canvas and closes the context menu", () => {
			const inside = { ...insideFrame(), contextMenuPosition };
			const refused = applyActions(inside, [
				{ type: "PASTE", data: withFrame },
			]);
			expect(refused).toEqual({ ...inside, contextMenuPosition: null });
			expect(refused.objects).toBe(inside.objects);
		});

		it("refuses a canvas lying in a group", () => {
			const inside = insideFrame();
			const inGroup = clipboardOf(
				openedOn(
					docOf({
						id: "group-1",
						type: "group",
						children: [rectDoc("a", 0, 0), frameDoc("frame-3", innerDoc())],
					}),
				),
				"group-1",
				"a",
				"frame-3",
			);
			expect(applyActions(inside, [{ type: "PASTE", data: inGroup }])).toBe(
				inside,
			);
		});

		it("takes anything else, and a canvas outside", () => {
			const inside = insideFrame();
			const pasted = applyActions(inside, [
				{ type: "PASTE", data: clipboardOf(outside, "outer-1") },
			]);
			expect(Object.keys(pasted.objects)).toHaveLength(
				Object.keys(inside.objects).length + 1,
			);
			const pastedOutside = applyActions(outside, [
				{ type: "PASTE", data: withFrame },
			]);
			expect(
				(
					pastedOutside.objects[
						pastedOutside.selection.objectIds[0]
					] as NestedCanvasState
				).type,
			).toBe("canvas");
		});
	});
});

/** The objects `ids` name as copied, the first being the top-level one. */
function clipboardOf(
	state: CanvasControllerState,
	...ids: string[]
): ClipboardData {
	return {
		__type: "jiscribe-canvas-clipboard",
		version: 1,
		objects: Object.fromEntries(ids.map((id) => [id, state.objects[id]])),
		rootIds: ids.slice(0, 1),
		center: { x: 0, y: 0 },
	};
}
