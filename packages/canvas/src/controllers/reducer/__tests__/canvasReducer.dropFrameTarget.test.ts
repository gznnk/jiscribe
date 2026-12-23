import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { runCommands } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import {
	FRAME_1_RECT,
	FRAME_2_RECT,
	dragAndRelease,
	dragEvent,
	dragTo,
	insideFirstOfTwo,
	moveDragOf,
	runDrag,
	twoFramesDoc,
} from "./support/frameDrop";
import {
	docOf,
	frameDoc,
	insideFrame,
	nestedDocOf,
	openedOn,
	savedDoc,
	select,
} from "./support/nestedCanvas";
import type { CanvasControllerState } from "../../CanvasTypes";

/**
 * Which canvas object a move drag inside another one would drop into, frame by
 * frame (collectDropFrames, findDropFrameId), and what the drag does while it is
 * over one.
 */

const A_1 = rectDoc("a-1", 100, 100, 40);
/** On a-1. */
const PRESS: Point = { x: 120, y: 120 };
/** Seen from inside frame-1: over frame-2, and short of it. */
const OVER_FRAME_2: Point = { x: 700, y: 100 };
const BETWEEN: Point = { x: 500, y: 100 };

/** The canvas object a drag of `targetId` held at `at` would drop into. */
const targetAt = (
	state: CanvasControllerState,
	at: Point,
	targetId = "a-1",
	press = PRESS,
): string | undefined =>
	moveDragOf(dragTo(state, targetId, press, at)).dropFrameId;

/** Dropped into another canvas object, the person is in that one. */
const enteredAfter = (
	held: CanvasControllerState,
	at: Point,
	mods: { alt?: boolean } = {},
): string | undefined =>
	runDrag(held, [dragEvent("dragEnd", "a-1", PRESS, at, mods)]).enteredCanvas
		?.frameId;

describe("canvasReducer (integration)", () => {
	describe("the canvas object a drag would drop into", () => {
		it("is the one under the pointer, its edge included, and none between them", () => {
			const inside = insideFirstOfTwo([A_1]);
			expect(targetAt(inside, OVER_FRAME_2)).toBe("frame-2");
			expect(targetAt(inside, { x: 600, y: 200 })).toBe("frame-2");
			expect(targetAt(inside, { x: 599, y: 200 })).toBeUndefined();
			expect(targetAt(inside, BETWEEN)).toBeUndefined();
			expect(targetAt(inside, { x: 200, y: 200 })).toBeUndefined();
		});

		it("is the topmost of several, whatever other shape lies over it", () => {
			const doc = docOf(rectDoc("top-1", 0, 0));
			const inside = insideFirstOfTwo(
				[A_1],
				[],
				[
					frameDoc("frame-3", doc, { x: 340, y: 0, width: 100, height: 100 }),
					rectDoc("outer-2", 300, 0, 200),
				],
			);
			expect(
				moveDragOf(dragTo(inside, "a-1", PRESS, BETWEEN)).dropFrames?.map(
					({ frameId }) => frameId,
				),
			).toEqual(["frame-3", "frame-2"]);
			expect(targetAt(inside, { x: 660, y: 100 })).toBe("frame-2");
			expect(targetAt(inside, { x: 720, y: 100 })).toBe("frame-3");
		});

		it("can be in a group of the outer document", () => {
			const inside = insideFirstOfTwo(
				[A_1],
				[],
				[
					{
						id: "outer-group",
						type: "group",
						children: [
							rectDoc("outer-2", 0, 300),
							frameDoc("frame-3", docOf(), {
								x: 300,
								y: 200,
								width: 100,
								height: 100,
							}),
						],
					},
				],
			);
			expect(targetAt(inside, { x: 700, y: 500 })).toBe("frame-3");
		});

		it("is none on the region of the one being edited, though another lies over it", () => {
			const inside = insideFrame(
				docOf(
					frameDoc(
						"frame-1",
						docOf(
							A_1,
							rectDoc("a-corner-1", 0, 0),
							rectDoc("a-corner-2", 390, 390),
						),
						FRAME_1_RECT,
					),
					// From x = 200 of frame-1's document on.
					frameDoc("frame-2", docOf(), { ...FRAME_2_RECT, x: 100, width: 300 }),
				),
			);
			expect(targetAt(inside, { x: 300, y: 100 })).toBeUndefined();
			expect(targetAt(inside, { x: 400, y: 100 })).toBeUndefined();
			expect(targetAt(inside, { x: 401, y: 100 })).toBe("frame-2");
		});

		it("is none with a side of 0", () => {
			const inside = insideFirstOfTwo(
				[A_1],
				[],
				[
					frameDoc("flat", docOf(rectDoc("flat-1", 0, 0)), {
						x: 220,
						y: 50,
						width: 60,
						height: 0,
					}),
				],
			);
			expect(targetAt(inside, BETWEEN)).toBeUndefined();
			expect(targetAt(inside, OVER_FRAME_2)).toBe("frame-2");
		});

		it("is not the one the drag was pressed over, wherever it goes from there", () => {
			// Put down short of frame-2, a-1 (570..610) reaches out over it.
			const inside = dragAndRelease(
				insideFirstOfTwo(
					[A_1],
					[],
					[frameDoc("frame-3", docOf(), { ...FRAME_2_RECT, y: 200 })],
				),
				"a-1",
				PRESS,
				{ x: 590, y: 100 },
			);
			const pressOverFrame2 = { x: 605, y: 100 };
			expect(
				targetAt(inside, OVER_FRAME_2, "a-1", pressOverFrame2),
			).toBeUndefined();
			expect(targetAt(inside, { x: 700, y: 500 }, "a-1", pressOverFrame2)).toBe(
				"frame-3",
			);
			// Grabbed at its part short of frame-2, that one is like any other;
			// frame-1, which is pressed over no longer, still is none.
			const held = dragTo(inside, "a-1", { x: 580, y: 100 }, OVER_FRAME_2);
			expect(moveDragOf(held).dropFrameId).toBe("frame-2");
			expect(
				moveDragOf(held).dropFrames?.map(({ frameId }) => frameId),
			).toEqual(["frame-3", "frame-2"]);
		});

		it("counts the press for that, not where the drag's first event already is", () => {
			const started = runDrag(insideFirstOfTwo([A_1]), [
				dragEvent("dragStart", "a-1", PRESS, OVER_FRAME_2),
			]);
			expect(enteredAfter(started, OVER_FRAME_2)).toBe("frame-2");
		});

		it("is judged anew by the release, from its own point", () => {
			const inside = insideFirstOfTwo([A_1]);
			const over = dragTo(inside, "a-1", PRESS, OVER_FRAME_2);
			expect(enteredAfter(over, BETWEEN)).toBe("frame-1");
			const between = dragTo(inside, "a-1", PRESS, BETWEEN);
			expect(moveDragOf(between).dropFrameId).toBeUndefined();
			expect(enteredAfter(between, OVER_FRAME_2)).toBe("frame-2");
		});

		it("is none once a host emptied the selection, or left it a connector alone", () => {
			const link = {
				id: "link",
				type: "connector",
				source: { anchor: { kind: "free", point: { x: 10, y: 300 } } },
				target: { anchor: { kind: "free", point: { x: 90, y: 300 } } },
			};
			const held = dragTo(
				insideFirstOfTwo([A_1, rectDoc("a-2", 200, 200), link]),
				"a-1",
				PRESS,
				OVER_FRAME_2,
			);
			for (const ids of [[], ["link"]]) {
				const reselected = runDrag(held, [
					select(...ids),
					dragEvent("drag", "a-1", PRESS, { x: 701, y: 100 }),
				]);
				expect(moveDragOf(reselected).dropFrameId).toBeUndefined();
				expect(enteredAfter(reselected, OVER_FRAME_2)).toBe("frame-1");
			}

			// Another shape is dropped in its stead.
			const dropped = runDrag(held, [
				select("a-2"),
				dragEvent("dragEnd", "a-1", PRESS, OVER_FRAME_2),
			]);
			expect(dropped.enteredCanvas?.frameId).toBe("frame-2");
			expect(dropped.selection.objectIds).toEqual(["a-2"]);
		});

		it("is none once a host selected what an Alt drag copied, the original staying", () => {
			const inside = insideFirstOfTwo([A_1]);
			const held = dragTo(inside, "a-1", PRESS, OVER_FRAME_2, { alt: true });
			expect(moveDragOf(held).dropFrameId).toBe("frame-2");

			const reselected = runDrag(held, [
				select("a-1"),
				dragEvent("drag", "a-1", PRESS, { x: 701, y: 100 }, { alt: true }),
			]);

			expect(moveDragOf(reselected).dropFrameId).toBeUndefined();
			const released = runDrag(reselected, [
				dragEvent("dragEnd", "a-1", PRESS, OVER_FRAME_2, { alt: true }),
			]);
			expect(released.enteredCanvas?.frameId).toBe("frame-1");
			expect(released.objects["a-1"]).toBeDefined();
			expect(nestedDocOf(savedDoc(released), "frame-2")).toEqual(
				nestedDocOf(savedDoc(inside), "frame-2"),
			);
		});

		it("is not looked for outside a canvas object, nor is there a drag in preview", () => {
			const outside = openedOn(twoFramesDoc());
			const held = dragTo(
				outside,
				"outer-1",
				{ x: 5, y: 255 },
				{ x: 350, y: 50 },
			);
			expect(moveDragOf(held).dropFrames).toBeUndefined();
			expect(moveDragOf(held).dropFrameId).toBeUndefined();

			const previewing = runCommands(insideFirstOfTwo([A_1]), "togglePreview");
			expect(
				dragTo(previewing, "a-1", PRESS, OVER_FRAME_2).drag?.kind,
			).not.toBe("move");
		});
	});

	describe("a drag over a canvas object it would drop into", () => {
		/** Its top edge snaps a-1's bottom edge down by 5 at y = 100. */
		const SNAPS_BY_5 = rectDoc("a-2", 200, 125, 40);

		it("follows the pointer without snapping, which is back off it", () => {
			const inside = insideFirstOfTwo([A_1, SNAPS_BY_5]);

			const over = moveDragOf(dragTo(inside, "a-1", PRESS, OVER_FRAME_2));
			expect(over.movePreview?.delta).toEqual({ x: 580, y: -20 });
			expect(over.snapFeedback).toEqual({ x: [], y: [] });

			const between = moveDragOf(
				runDrag(dragTo(inside, "a-1", PRESS, OVER_FRAME_2), [
					dragEvent("drag", "a-1", PRESS, BETWEEN),
				]),
			);
			expect(between.movePreview?.delta).toEqual({ x: 380, y: -15 });
			expect(between.snapFeedback?.y).toHaveLength(1);
		});

		it("follows the pointer on both axes with Shift held, which locks one off it", () => {
			const inside = insideFirstOfTwo([A_1]);

			const over = moveDragOf(
				dragTo(inside, "a-1", PRESS, OVER_FRAME_2, { shift: true }),
			);
			expect(over.movePreview?.delta).toEqual({ x: 580, y: -20 });
			expect(over.axisLockFeedback).toBeNull();

			const between = moveDragOf(
				dragTo(inside, "a-1", PRESS, BETWEEN, { shift: true }),
			);
			expect(between.movePreview?.delta).toEqual({ x: 380, y: 0 });
			expect(between.axisLockFeedback).toEqual({ y: 120 });
		});

		it("is marked and unmarked by a frame that moves nothing", () => {
			// Below frame-2 the drag is held 5 above the pointer, right where the
			// pointer then goes.
			const inside = insideFirstOfTwo([A_1, rectDoc("a-2", 200, 218, 40)]);
			const below = dragTo(inside, "a-1", PRESS, { x: 700, y: 203 });
			expect(moveDragOf(below).dropFrameId).toBeUndefined();
			expect(moveDragOf(below).movePreview?.delta).toEqual({ x: 580, y: 78 });

			const over = runDrag(below, [
				dragEvent("drag", "a-1", PRESS, { x: 700, y: 198 }),
			]);
			expect(over.objects).toBe(below.objects);
			expect(moveDragOf(over).dropFrameId).toBe("frame-2");
			expect(moveDragOf(over).snapFeedback).toEqual({ x: [], y: [] });

			const belowAgain = runDrag(over, [
				dragEvent("drag", "a-1", PRESS, { x: 700, y: 203 }),
			]);
			expect(belowAgain.objects).toBe(below.objects);
			expect(moveDragOf(belowAgain).dropFrameId).toBeUndefined();
		});
	});
});
