import type { CanvasDoc } from "@jiscribe/doc";
import {
	advanceTextMeasurementGeneration,
	createCanvasParser,
	createEstimateTextMeasurement,
	offerTextMeasurement,
	resetTextMeasurementForTests,
} from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { applyActions, runCommands } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import {
	FRAME_1_RECT,
	FRAME_2_RECT,
	dragAndRelease,
	dragEvent,
	dragTo,
	insideFirstOfTwo,
	runDrag,
	twoFramesDoc,
} from "./support/frameDrop";
import {
	LEAVE,
	docObject,
	docOf,
	enter,
	frameDoc,
	insideFrame,
	nestedDocOf,
	nestedToOuter,
	nudge,
	openedOn,
	savedDoc,
	select,
	singleMemberGroupDoc,
	toScreen,
} from "./support/nestedCanvas";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import { ZOOM } from "../../utils/camera/zoom";
import { mapViewportOutOfFrameUnclamped } from "../../utils/enteredCanvas/mapViewportThroughFit";
import type { CanvasAction } from "../CanvasActions";

/**
 * A move drag inside one canvas object released over another
 * (dropSelectionIntoFrame, switchCanvas): what both documents hold, what the
 * person sees, and the one history entry it leaves.
 */

const frameOf = (state: CanvasControllerState, id: string) => {
	const { cx, cy, width, height } = state.objects[id] as unknown as {
		cx: number;
		cy: number;
		width: number;
		height: number;
	};
	return { cx, cy, width, height };
};

const rootIdsOf = (doc: CanvasDoc): string[] =>
	doc.root.map((object) => object.id);

/** Parses as a host reloading the saved file would, a repeated id being refused. */
const expectLoadable = (doc: CanvasDoc): void => {
	expect(createCanvasParser().parse(JSON.stringify(doc)).kind).toBe("ok");
};

const ownedEnd = (id: string) => ({
	owner: { id },
	anchor: { kind: "center" },
});
const freeEnd = (x: number, y: number) => ({
	anchor: { kind: "free", point: { x, y } },
});
const connectorDoc = (
	id: string,
	source: unknown,
	target: unknown,
	extra: Record<string, unknown> = {},
) => ({ id, type: "connector", source, target, ...extra });

/** On a-1, a rect at 100..140. */
const PRESS: Point = { x: 120, y: 120 };
/** Over frame-2, at (200, 200) of its document. */
const OVER_FRAME_2: Point = { x: 700, y: 100 };
/** What a drag from PRESS to OVER_FRAME_2 adds to a position. */
const OFFSET: Point = { x: 80, y: 80 };

const A_1 = rectDoc("a-1", 100, 100, 40);

/** a-1 dragged from frame-1 into frame-2. */
const dropA1 = (state: CanvasControllerState): CanvasControllerState =>
	dragAndRelease(state, "a-1", PRESS, OVER_FRAME_2);

describe("canvasReducer (integration)", () => {
	describe("a drag released over another canvas object", () => {
		it("takes the shape out of the one and puts it into the other, in front, under its own id", () => {
			const dropped = dropA1(insideFirstOfTwo([A_1]));

			const file = savedDoc(dropped);
			expect(rootIdsOf(nestedDocOf(file, "frame-1"))).toEqual([
				"a-corner-1",
				"a-corner-2",
			]);
			expect(rootIdsOf(nestedDocOf(file, "frame-2"))).toEqual([
				"b-corner-1",
				"b-corner-2",
				"a-1",
			]);
			expectLoadable(file);
		});

		it("keeps the size and puts the point that was grabbed under the pointer", () => {
			const inside = insideFirstOfTwo([A_1]);
			// Not the middle of the shape, so that its own position is off the pointer.
			const press = { x: 110, y: 130 };
			const pointer = toScreen(inside.viewport, OVER_FRAME_2);

			const dropped = dragAndRelease(inside, "a-1", press, OVER_FRAME_2);

			const { cx, cy, width, height } = frameOf(dropped, "a-1");
			expect({ width, height }).toEqual({ width: 40, height: 40 });
			// Where the grabbed point is in the shape: 10 left of and 10 below its centre.
			const grabbed = toScreen(dropped.viewport, { x: cx - 10, y: cy + 10 });
			expect(grabbed.x).toBeCloseTo(pointer.x, 8);
			expect(grabbed.y).toBeCloseTo(pointer.y, 8);
		});

		it("takes the person along, with the shape selected and no pass in between outside", () => {
			const held = dragTo(insideFirstOfTwo([A_1]), "a-1", PRESS, OVER_FRAME_2);
			const dropped = runDrag(held, [
				dragEvent("dragEnd", "a-1", PRESS, OVER_FRAME_2),
			]);

			expect(held.enteredCanvas?.frameId).toBe("frame-1");
			expect(dropped.enteredCanvas?.frameId).toBe("frame-2");
			expect(dropped.pendingScopeChange).toBeNull();
			expect(dropped.drag).toBeNull();
			expect(dropped.selection).toEqual(held.selection);
			expect(dropped.multiSelectGroup).toBeNull();
			// Drawn around the person from now on: frame-1 without the shape.
			const outer = dropped.enteredCanvas?.outer.objects["frame-1"] as
				{ doc?: CanvasDoc } | undefined;
			expect(rootIdsOf(outer?.doc as CanvasDoc)).not.toContain("a-1");
		});

		it("selects several shapes in the order they were selected, under one frame", () => {
			const inside = applyActions(
				insideFirstOfTwo([A_1, rectDoc("a-2", 200, 100, 40)]),
				[select("a-2", "a-1")],
			);

			const dropped = dropA1(inside);

			expect(dropped.selection.objectIds).toEqual(["a-2", "a-1"]);
			expect(dropped.multiSelectGroup).toMatchObject({
				cx: 170 + OFFSET.x,
				cy: 120 + OFFSET.y,
				width: 140,
				height: 40,
			});
			// In front, in the order they were drawn in.
			expect(rootIdsOf(nestedDocOf(savedDoc(dropped), "frame-2"))).toEqual([
				"b-corner-1",
				"b-corner-2",
				"a-1",
				"a-2",
			]);
		});

		it.each([
			["at the zoom the frame was entered at", {}],
			// Twice what the outer document may be zoomed to.
			["zoomed in as far as it goes inside", { zoom: ZOOM.MAX }],
		])("moves nothing else on screen, %s", (_, camera) => {
			const entered = insideFirstOfTwo([A_1]);
			const inside: CanvasControllerState = {
				...entered,
				viewport: { ...entered.viewport, ...camera },
			};
			const outerPoint = { x: 330, y: 40 };
			const nestedPoint = { x: 390, y: 390 };
			const nestedAt = nestedToOuter(
				nestedDocOf(savedDoc(inside), "frame-2"),
				FRAME_2_RECT,
				nestedPoint,
			);
			const viewportOutside = (state: CanvasControllerState) => {
				if (state.enteredCanvas === null) {
					throw new Error("expected to be inside a canvas");
				}
				return mapViewportOutOfFrameUnclamped(
					state.viewport,
					state.enteredCanvas.fit,
				);
			};
			const outerBefore = toScreen(viewportOutside(inside), outerPoint);
			const nestedBefore = toScreen(viewportOutside(inside), nestedAt);

			// Grabbed at its top left corner and put down in frame-2's bottom right one,
			// so that it reaches out of what that one showed.
			const dropped = dragAndRelease(
				inside,
				"a-1",
				{ x: 101, y: 101 },
				{ x: 798, y: 198 },
			);

			expect(frameOf(dropped, "a-1").cx).toBeGreaterThan(400);
			const outerAfter = toScreen(viewportOutside(dropped), outerPoint);
			const nestedAfter = toScreen(dropped.viewport, nestedPoint);
			expect(outerAfter.x).toBeCloseTo(outerBefore.x, 8);
			expect(outerAfter.y).toBeCloseTo(outerBefore.y, 8);
			expect(nestedAfter.x).toBeCloseTo(nestedBefore.x, 8);
			expect(nestedAfter.y).toBeCloseTo(nestedBefore.y, 8);
		});

		it("brings a zoom past the inside range to its end, about the centre of the view", () => {
			// Nothing in it, so frame-2 draws its document at full size: a zoom the
			// small-scale frame-1 allows is past what it allows.
			const inside = insideFrame(
				docOf(
					frameDoc(
						"frame-1",
						docOf(A_1, rectDoc("a-corner", 390, 390)),
						FRAME_1_RECT,
					),
					frameDoc("frame-2", docOf(), FRAME_2_RECT),
				),
			);
			const scale = inside.enteredCanvas?.fit.scale ?? 0;
			const zoomedIn = {
				...inside,
				viewport: { ...inside.viewport, zoom: ZOOM.MAX },
			};
			expect(scale).toBeLessThan(1);
			const centre = {
				x: zoomedIn.viewport.width / 2,
				y: zoomedIn.viewport.height / 2,
			};

			const dropped = dropA1(zoomedIn);

			expect(dropped.viewport.zoom).toBe(ZOOM.MAX);
			// The outer point in the middle of the view before.
			const outside = mapViewportOutOfFrameUnclamped(
				zoomedIn.viewport,
				inside.enteredCanvas?.fit ?? { scale: 1, offsetX: 0, offsetY: 0 },
			);
			const outerCentre = {
				x: outside.minX + centre.x / outside.zoom,
				y: outside.minY + centre.y / outside.zoom,
			};
			const centreAfter = toScreen(dropped.viewport, {
				x: outerCentre.x - FRAME_2_RECT.x,
				y: outerCentre.y - FRAME_2_RECT.y,
			});
			expect(centreAfter.x).toBeCloseTo(centre.x, 6);
			expect(centreAfter.y).toBeCloseTo(centre.y, 6);
		});

		it("puts the shape into an empty document at full size, from the frame's corner", () => {
			const inside = insideFrame(
				docOf(
					frameDoc("frame-1", docOf(A_1, rectDoc("a-corner", 390, 390)), {
						x: 0,
						y: 0,
						width: 145,
						height: 145,
					}),
					frameDoc("frame-2", docOf(), FRAME_2_RECT),
				),
			);
			const { fit } = inside.enteredCanvas ?? {};
			// (30, 40) into frame-2, whose document is drawn as it is.
			const at = {
				x: (330 - (fit?.offsetX ?? 0)) / (fit?.scale ?? 1),
				y: (40 - (fit?.offsetY ?? 0)) / (fit?.scale ?? 1),
			};

			const dropped = dragAndRelease(inside, "a-1", PRESS, at);

			expect(dropped.enteredCanvas?.fit).toEqual({
				scale: 1,
				offsetX: 300,
				offsetY: 0,
			});
			expect(frameOf(dropped, "a-1").cx).toBeCloseTo(30, 8);
			expect(frameOf(dropped, "a-1").cy).toBeCloseTo(40, 8);
		});

		it("keeps what the other document states beside its objects, unknown ones included", () => {
			const unknown = { id: "hexagram-1", type: "hexagram", spikes: 6 };
			const second = {
				...docOf(rectDoc("b-1", 0, 0), unknown, rectDoc("b-2", 90, 90)),
				background: "#fafafa",
				view: { padding: { top: 10, left: 20 } },
				meta: { name: "second" },
			} as unknown as CanvasDoc;
			const inside = insideFrame(
				docOf(
					frameDoc("frame-1", docOf(A_1), FRAME_1_RECT),
					frameDoc("frame-2", second, FRAME_2_RECT),
				),
			);
			// frame-1 draws its one small rect at full size, in its middle.
			const { offsetX, offsetY } = inside.enteredCanvas?.fit ?? {
				offsetX: 0,
				offsetY: 0,
			};

			const dropped = dragAndRelease(inside, "a-1", PRESS, {
				x: 350 - offsetX,
				y: 50 - offsetY,
			});

			const file = savedDoc(dropped);
			const { root, ...documentFields } = nestedDocOf(file, "frame-2");
			const { root: secondRoot, ...secondFields } = second;
			expect(documentFields).toEqual(secondFields);
			expect(root.slice(0, 3)).toEqual(secondRoot);
			expect(root[3].id).toBe("a-1");
			// The last shape of frame-1 went.
			expect(nestedDocOf(file, "frame-1").root).toEqual([]);
			expectLoadable(file);
		});

		it("leaves one commit, one history entry and one save request", () => {
			const inside = insideFirstOfTwo([A_1]);
			const dropped = dropA1(inside);
			expect(dropped.commitVersion).toBe(inside.commitVersion + 1);
			expect(dropped.history.past).toHaveLength(1);
			expect(dropped.saveRequest.version).toBe(inside.saveRequest.version + 1);
		});

		it("leaves every object it did not touch as it was, in both documents", () => {
			const inside = insideFirstOfTwo([A_1]);
			const second = applyActions(inside, [LEAVE, enter("frame-2")]);

			const dropped = dropA1(inside);

			expect(dropped.objects["b-corner-1"]).toBe(second.objects["b-corner-1"]);
			const back = applyActions(dropped, [LEAVE, enter("frame-1")]);
			expect(back.objects["a-corner-1"]).toBe(inside.objects["a-corner-1"]);
		});
	});

	describe("connectors around shapes dropped into another canvas object", () => {
		const A_2 = rectDoc("a-2", 200, 100, 40);
		const KEPT = rectDoc("a-kept", 100, 300, 40);

		it("take along one whose ends both moved, with its waypoints and label", () => {
			const link = connectorDoc("link", ownedEnd("a-1"), ownedEnd("a-2"), {
				points: [
					{ x: 120, y: 60 },
					{ x: 220, y: 60 },
				],
				label: { text: "both", position: 0.5 },
			});
			const inside = applyActions(insideFirstOfTwo([A_1, A_2, link]), [
				select("a-1", "a-2"),
			]);
			const before = inside.objects["link"] as ConnectorState;

			const dropped = dropA1(inside);

			const after = dropped.objects["link"] as ConnectorState;
			expect(after.points).toEqual(
				before.points.map(({ x, y }) => ({
					x: x + OFFSET.x,
					y: y + OFFSET.y,
				})),
			);
			expect(after.source).toEqual(before.source);
			expect(after.target).toEqual(before.target);
			expect(after.text).toEqual(before.text);
			// Never selected beside shapes.
			expect(dropped.selection.objectIds).toEqual(["a-1", "a-2"]);
			expect(
				rootIdsOf(nestedDocOf(savedDoc(dropped), "frame-1")),
			).not.toContain("link");
		});

		it("take along one from a moved shape to a free point, the point included", () => {
			const link = connectorDoc("link", ownedEnd("a-1"), freeEnd(250, 200));
			const dropped = dropA1(insideFirstOfTwo([A_1, link]));

			expect((dropped.objects["link"] as ConnectorState).target).toEqual(
				freeEnd(250 + OFFSET.x, 200 + OFFSET.y),
			);
		});

		it("leave one to a shape that stays behind, its lost end where it was drawn before the drag", () => {
			const link = connectorDoc("link", ownedEnd("a-1"), ownedEnd("a-kept"));
			const dropped = dropA1(insideFirstOfTwo([A_1, KEPT, link]));

			const left = docObject(nestedDocOf(savedDoc(dropped), "frame-1"), "link");
			// a-1 was 100..140, and a-kept is straight below it.
			expect(left.source).toEqual(freeEnd(120, 140));
			expect((left.target as { owner: unknown }).owner).toEqual({
				id: "a-kept",
			});
			expect(dropped.objects["link"]).toBeUndefined();
			expectLoadable(savedDoc(dropped));
		});
	});

	describe("groups around shapes dropped into another canvas object", () => {
		const groupDoc = (id: string, ...children: unknown[]) => ({
			id,
			type: "group",
			children,
		});
		const A_2 = rectDoc("a-2", 200, 100, 40);

		it("moves a whole group with what is in it", () => {
			const inside = insideFirstOfTwo([groupDoc("a-group", A_1, A_2)]);

			const dropped = dropA1(inside);

			expect(dropped.selection.objectIds).toEqual(["a-group"]);
			expect(frameOf(dropped, "a-group")).toEqual({
				cx: 170 + OFFSET.x,
				cy: 120 + OFFSET.y,
				width: 140,
				height: 40,
			});
			expect(frameOf(dropped, "a-1").cx).toBe(120 + OFFSET.x);
			const file = savedDoc(dropped);
			expect(rootIdsOf(nestedDocOf(file, "frame-2"))).toEqual([
				"b-corner-1",
				"b-corner-2",
				"a-group",
			]);
			expectLoadable(file);
		});

		it("takes a selected child out of its group, which is settled as after a delete", () => {
			const inside = applyActions(
				insideFirstOfTwo([
					groupDoc("a-pair", A_1, A_2),
					groupDoc(
						"a-three",
						rectDoc("a-3", 100, 300, 40),
						rectDoc("a-4", 200, 300, 40),
						rectDoc("a-5", 300, 300, 40),
					),
					singleMemberGroupDoc("a-single", "a-6", 50, 200),
				]),
				[select("a-1", "a-5", "a-6")],
			);

			const dropped = dropA1(inside);

			expect(dropped.objects["a-1"].parentId).toBeUndefined();
			expect(dropped.objects["a-5"].parentId).toBeUndefined();
			const file = savedDoc(dropped);
			expect(rootIdsOf(nestedDocOf(file, "frame-2")).slice(2)).toEqual([
				"a-1",
				"a-5",
				"a-6",
			]);
			// Left with one member and with none: gone, the member in its place.
			const first = nestedDocOf(file, "frame-1");
			expect(rootIdsOf(first)).toEqual([
				"a-2",
				"a-three",
				"a-corner-1",
				"a-corner-2",
			]);
			const back = applyActions(dropped, [LEAVE, enter("frame-1")]);
			expect(frameOf(back, "a-three")).toMatchObject({ cx: 170, width: 140 });
			expectLoadable(file);
		});

		it("moves a group once when a host selected it with its own child", () => {
			const inside = applyActions(
				insideFirstOfTwo([groupDoc("a-group", A_1, A_2)]),
				[select("a-group", "a-1")],
			);
			expect(inside.selection.objectIds).toEqual(["a-group", "a-1"]);

			const dropped = dropA1(inside);

			expect(dropped.selection.objectIds).toEqual(["a-group"]);
			expect(frameOf(dropped, "a-1").cx).toBe(120 + OFFSET.x);
			expect(frameOf(dropped, "a-2").cx).toBe(220 + OFFSET.x);
			expectLoadable(savedDoc(dropped));
		});
	});

	describe("an Alt drag released over another canvas object", () => {
		it("puts the copy there and gives the document it was made in back as it was", () => {
			const inside = applyActions(
				insideFirstOfTwo([singleMemberGroupDoc("a-single", "a-1", 100, 100)]),
				[select("a-1")],
			);
			const press = { x: 105, y: 105 };

			const dropped = dragAndRelease(inside, "a-1", press, OVER_FRAME_2, {
				alt: true,
			});

			const [copyId] = dropped.selection.objectIds;
			expect(copyId).not.toBe("a-1");
			expect(frameOf(dropped, copyId)).toEqual({
				cx: 200,
				cy: 200,
				width: 10,
				height: 10,
			});
			const file = savedDoc(dropped);
			// The group of one stands: nothing in it was edited.
			expect(nestedDocOf(file, "frame-1")).toEqual(
				nestedDocOf(savedDoc(inside), "frame-1"),
			);
			expectLoadable(file);
			const back = applyActions(dropped, [LEAVE, enter("frame-1")]);
			expect(back.objects["a-single"]).toBe(inside.objects["a-single"]);
			expect(dropped.history.past).toHaveLength(1);
		});
	});

	describe("undo and redo of a drop into another canvas object", () => {
		const shapesIn = (state: CanvasControllerState, frameId: string) =>
			rootIdsOf(nestedDocOf(savedDoc(state), frameId)).filter(
				(id) => !id.includes("corner"),
			);
		const expectShapes = (
			state: CanvasControllerState,
			first: string[],
			second: string[],
		) => {
			expect(shapesIn(state, "frame-1")).toEqual(first);
			expect(shapesIn(state, "frame-2")).toEqual(second);
		};

		it("take the shape back and forth, the person staying in the second one", () => {
			const dropped = dropA1(insideFirstOfTwo([A_1]));
			expectShapes(dropped, [], ["a-1"]);

			const undone = runCommands(dropped, "undo");
			expectShapes(undone, ["a-1"], []);
			expect(undone.enteredCanvas?.frameId).toBe("frame-2");
			expect(undone.objects["a-1"]).toBeUndefined();
			expect(undone.selection.objectIds).toEqual([]);

			const redone = runCommands(undone, "redo");
			expectShapes(redone, [], ["a-1"]);
			expect(redone.enteredCanvas?.frameId).toBe("frame-2");
			expect(redone.objects["a-1"]).toBe(dropped.objects["a-1"]);
		});

		it("work from outside, and from inside the first one", () => {
			const outside = applyActions(dropA1(insideFirstOfTwo([A_1])), [LEAVE]);
			const undoneOutside = runCommands(outside, "undo");
			expect(undoneOutside.enteredCanvas).toBeNull();
			expectShapes(undoneOutside, ["a-1"], []);

			const inFirst = applyActions(outside, [enter("frame-1")]);
			const undoneInFirst = runCommands(inFirst, "undo");
			expect(undoneInFirst.enteredCanvas?.frameId).toBe("frame-1");
			expect(frameOf(undoneInFirst, "a-1").cx).toBe(120);
			const redoneInFirst = runCommands(undoneInFirst, "redo");
			expect(redoneInFirst.objects["a-1"]).toBeUndefined();
			expectShapes(redoneInFirst, [], ["a-1"]);
		});

		it("go on to the edits made before the drop and after it, in either one", () => {
			const start = insideFirstOfTwo([A_1]);
			const nudged = applyActions(start, nudge("a-corner-1"));
			const dropped = dropA1(nudged);
			const nudgedInSecond = applyActions(dropped, nudge("a-1"));
			expect(frameOf(nudgedInSecond, "a-1").cx).toBe(120 + OFFSET.x + 1);

			const undoneAll = runCommands(nudgedInSecond, "undo", "undo", "undo");

			expect(undoneAll.enteredCanvas?.frameId).toBe("frame-2");
			expect(savedDoc(undoneAll)).toEqual(savedDoc(start));
			const redoneAll = runCommands(undoneAll, "redo", "redo", "redo");
			expect(savedDoc(redoneAll)).toEqual(savedDoc(nudgedInSecond));
		});
	});

	describe("the boxes of shapes dropped into another canvas object", () => {
		let ratio = 0.5;

		beforeEach(() => {
			ratio = 0.5;
			resetTextMeasurementForTests();
			offerTextMeasurement({
				source: "renderer",
				createMeasurer: (font) => (text) => text.length * font.fontSize * ratio,
			});
		});

		// What vitest.setup.ts offers, put back for the tests after these.
		afterEach(() => {
			resetTextMeasurementForTests();
			offerTextMeasurement(createEstimateTextMeasurement());
		});

		const textDoc = (id: string, text: string) => ({
			id,
			type: "text",
			x: 100,
			y: 100,
			text,
		});
		const REMEASURE: CanvasAction = { type: "REMEASURE_TEXT" };

		const expectFreshBox = (state: CanvasControllerState, id: string) => {
			const measured = applyActions(state, [REMEASURE]);
			expect(frameOf(state, id)).toEqual(frameOf(measured, id));
		};

		it("fit a text that this very drag's start committed", () => {
			const inside = insideFirstOfTwo([textDoc("a-text", "Short")]);
			const press = { x: 105, y: 105 };
			const editing: CanvasControllerState = {
				...inside,
				selection: selectionOf(["a-text"], textSlotPartSelection("body")),
				mode: { kind: "textEdit", draft: { text: "A good deal longer" } },
			};

			// Released on the very event the drag starts with, no frame in between.
			const dropped = runDrag(editing, [
				dragEvent("dragStart", "a-text", press, OVER_FRAME_2),
				dragEvent("dragEnd", "a-text", press, OVER_FRAME_2),
			]);

			expect(dropped.enteredCanvas?.frameId).toBe("frame-2");
			expect(frameOf(dropped, "a-text").width).toBeGreaterThan(
				frameOf(inside, "a-text").width,
			);
			expectFreshBox(dropped, "a-text");
		});

		it("fit the face that landed during the drag, as do those around them", () => {
			// Both documents are measured before the face lands, frame-2's by a visit.
			const inside = applyActions(
				insideFirstOfTwo(
					[
						textDoc("a-text", "Arrives late"),
						textDoc("a-kept", "Arrives late as well"),
					],
					[textDoc("b-text", "Was here before")],
					[textDoc("outer-text", "Around them all")],
				),
				[LEAVE, enter("frame-2"), LEAVE, enter("frame-1")],
			);
			const press = { x: 105, y: 105 };
			const held = dragTo(inside, "a-text", press, OVER_FRAME_2);
			ratio = 0.9;
			advanceTextMeasurementGeneration();

			const dropped = runDrag(held, [
				REMEASURE,
				dragEvent("dragEnd", "a-text", press, OVER_FRAME_2),
			]);

			expect(frameOf(dropped, "a-text").width).toBeGreaterThan(
				frameOf(inside, "a-text").width,
			);
			expectFreshBox(dropped, "a-text");
			expectFreshBox(dropped, "b-text");
			const outside = applyActions(dropped, [LEAVE, REMEASURE]);
			expect(dropped.enteredCanvas?.outer.objects["outer-text"]).toEqual(
				outside.objects["outer-text"],
			);
			const back = applyActions(outside, [enter("frame-1")]);
			expect(frameOf(back, "a-kept").width).toBeGreaterThan(
				frameOf(inside, "a-kept").width,
			);
			expectFreshBox(back, "a-kept");
		});
	});

	describe("a drag that has no other canvas object to go into", () => {
		it("stays in its own, wherever it is released", () => {
			const inside = insideFirstOfTwo([A_1]);
			// Out of frame-1's region, short of frame-2.
			const released = dragAndRelease(inside, "a-1", PRESS, { x: 500, y: 120 });

			expect(released.enteredCanvas).toBe(inside.enteredCanvas);
			expect(frameOf(released, "a-1").cx).toBe(500);
			expect(nestedDocOf(savedDoc(released), "frame-2")).toEqual(
				nestedDocOf(savedDoc(inside), "frame-2"),
			);
		});

		it("moves an outer shape over a frame as ever, outside every canvas object", () => {
			const released = dragAndRelease(
				openedOn(twoFramesDoc()),
				"outer-1",
				{ x: 5, y: 255 },
				{ x: 350, y: 50 },
				{ ctrl: true },
			);
			expect(released.enteredCanvas).toBeNull();
			expect(frameOf(released, "outer-1")).toMatchObject({ cx: 350, cy: 50 });
		});
	});
});
