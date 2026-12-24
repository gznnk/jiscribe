import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { VERTEX_PART_KIND } from "../../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import type { CanvasEvent } from "../../../../registry/GestureHandlerTypes";
import {
	formatVertexHandleAction,
	parseVertexHandleAction,
	type VertexHandleSide,
} from "../vertexHandleAction";
import { VertexHandleDragHandler } from "../VertexHandleDragHandler";

const handler = new VertexHandleDragHandler();

type Vertex = Point & { handleIn?: Point; handleOut?: Point };

const PICKED_VERTEX_1 = {
	kind: VERTEX_PART_KIND,
	ranges: [{ anchorId: "1", focusId: "1" }],
};

/** A polyline with vertex 1 picked, ready for a drag on one of its handles. */
const makeState = (points: Vertex[]): CanvasControllerState => {
	const poly = { id: "poly-1", type: "polyline", points };
	const selection = { ...selectionOf(["poly-1"]), part: PICKED_VERTEX_1 };
	return {
		objects: { "poly-1": poly },
		rootIds: ["poly-1"],
		selection,
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
		commitVersion: 3,
		drag: {
			kind: "inert",
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			startSnapshot: {
				objects: { "poly-1": poly },
				keyPoints: {},
				snapCandidates: null,
				selection,
				selectedIdsWithDescendants: new Set(),
				multiSelectGroup: null,
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
			},
		},
	} as unknown as CanvasControllerState;
};

const makeEvent = (
	type: CanvasEvent["type"],
	last: Point,
	side: VertexHandleSide,
	mods: Partial<CanvasEvent["mods"]> = {},
	targetAction = formatVertexHandleAction(1, side),
): CanvasEvent =>
	({
		type,
		targetKind: "control",
		targetId: "poly-1",
		targetAction,
		button: 0,
		last,
		mods: { shift: false, alt: false, ctrl: false, meta: false, ...mods },
	}) as unknown as CanvasEvent;

const vertexAt = (state: CanvasControllerState, index: number): Vertex =>
	(state.objects["poly-1"] as unknown as { points: Vertex[] }).points[index];

/** Runs dragStart on the `side` handle of vertex 1, then the given frames, returning every state. */
const dragHandle = (
	state: CanvasControllerState,
	side: VertexHandleSide,
	frames: {
		type: "drag" | "dragEnd";
		last: Point;
		mods?: Partial<CanvasEvent["mods"]>;
	}[],
): CanvasControllerState[] => {
	const states = [
		handler.handle(state, makeEvent("dragStart", { x: 0, y: 0 }, side)),
	];
	for (const frame of frames) {
		states.push(
			handler.handle(
				states[states.length - 1],
				makeEvent(frame.type, frame.last, side, frame.mods),
			),
		);
	}
	return states;
};

/** Vertex 1 at (100, 0) with handles in one line, 20 long in and 40 long out. */
const LINED_UP: Vertex[] = [
	{ x: 0, y: 0 },
	{ x: 100, y: 0, handleIn: { x: -20, y: 0 }, handleOut: { x: 40, y: 0 } },
	{ x: 200, y: 0 },
];

describe("vertexHandleAction", () => {
	it("reads back what it writes", () => {
		expect(parseVertexHandleAction(formatVertexHandleAction(12, "in"))).toEqual(
			{ vertexIndex: 12, side: "in" },
		);
	});

	it("reads nothing from a malformed action", () => {
		for (const action of [
			"vertex-handle:1",
			"vertex-handle:1:up",
			"vertex-handle:-1:in",
			"vertex-handle:1.5:in",
			"vertex-handle::in",
			"vertex-handle:1:in:extra",
			"vertex-insert:1",
		]) {
			expect(parseVertexHandleAction(action)).toBeNull();
		}
	});
});

describe("VertexHandleDragHandler", () => {
	it("moves the dragged handle's tip to the cursor, the vertex staying put", () => {
		const end = dragHandle(makeState(LINED_UP), "out", [
			{ type: "dragEnd", last: { x: 100, y: 50 }, mods: { alt: true } },
		])[1];

		expect(vertexAt(end, 1)).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: -20, y: 0 },
			handleOut: { x: 0, y: 50 },
		});
		expect(vertexAt(end, 0)).toEqual({ x: 0, y: 0 });
	});

	it("turns the opposite handle along, keeping its length, when the two were in one line", () => {
		const end = dragHandle(makeState(LINED_UP), "out", [
			{ type: "dragEnd", last: { x: 100, y: 50 } },
		])[1];

		expect(vertexAt(end, 1)).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: 0, y: -20 },
			handleOut: { x: 0, y: 50 },
		});
	});

	it("leaves the opposite handle alone when the two were not in one line", () => {
		const end = dragHandle(
			makeState([
				{ x: 0, y: 0 },
				{
					x: 100,
					y: 0,
					handleIn: { x: -20, y: 5 },
					handleOut: { x: 40, y: 0 },
				},
			]),
			"out",
			[{ type: "dragEnd", last: { x: 100, y: 50 } }],
		)[1];

		expect(vertexAt(end, 1).handleIn).toEqual({ x: -20, y: 5 });
	});

	it("frees the opposite handle on frames with Alt held and links it again once let go", () => {
		const [, withAlt, released] = dragHandle(makeState(LINED_UP), "in", [
			{ type: "drag", last: { x: 100, y: 30 }, mods: { alt: true } },
			{ type: "dragEnd", last: { x: 100, y: 30 } },
		]);

		expect(vertexAt(withAlt, 1)).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: 0, y: 30 },
			handleOut: { x: 40, y: 0 },
		});
		expect(vertexAt(released, 1)).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: 0, y: 30 },
			handleOut: { x: 0, y: -40 },
		});
	});

	it("moves the one handle a vertex holds", () => {
		const end = dragHandle(
			makeState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0, handleOut: { x: 40, y: 0 } },
			]),
			"out",
			[{ type: "dragEnd", last: { x: 130, y: 20 } }],
		)[1];

		expect(vertexAt(end, 1)).toEqual({
			x: 100,
			y: 0,
			handleOut: { x: 30, y: 20 },
		});
	});

	it("locks the tip to an axis through the vertex with Shift", () => {
		const end = dragHandle(makeState(LINED_UP), "out", [
			{
				type: "dragEnd",
				last: { x: 160, y: 7 },
				mods: { shift: true, alt: true },
			},
		])[1];

		expect(vertexAt(end, 1).handleOut).toEqual({ x: 60, y: 0 });
		expect(end.drag?.axisLockFeedback).toEqual({ y: 0 });
	});

	it("keeps the vertex picked and commits once, on dragEnd", () => {
		const [afterStart, afterDrag, end] = dragHandle(
			makeState(LINED_UP),
			"out",
			[
				{ type: "drag", last: { x: 100, y: 50 } },
				{ type: "dragEnd", last: { x: 100, y: 60 } },
			],
		);

		expect(afterStart.drag?.kind).toBe("vertex");
		for (const state of [afterStart, afterDrag, end]) {
			expect(state.selection.part).toEqual(PICKED_VERTEX_1);
		}
		expect(afterStart.commitVersion).toBe(3);
		expect(afterDrag.commitVersion).toBe(3);
		expect(end.commitVersion).toBe(4);
	});

	it("does nothing for a handle the vertex does not hold, or a malformed action", () => {
		const state = makeState([
			{ x: 0, y: 0 },
			{ x: 100, y: 0, handleOut: { x: 40, y: 0 } },
		]);
		for (const event of [
			makeEvent("dragStart", { x: 0, y: 0 }, "in"),
			makeEvent("drag", { x: 0, y: 0 }, "in"),
			makeEvent("dragEnd", { x: 0, y: 0 }, "in"),
			makeEvent("doubleClick", { x: 0, y: 0 }, "in"),
			makeEvent("dragEnd", { x: 0, y: 0 }, "out", {}, "vertex-handle:9:out"),
			makeEvent("dragEnd", { x: 0, y: 0 }, "out", {}, "vertex-handle:1:up"),
		]) {
			expect(handler.handle(state, event)).toBe(state);
		}
	});

	it("removes the handle on a double click, keeping the other, as one edit", () => {
		const next = handler.handle(
			makeState(LINED_UP),
			makeEvent("doubleClick", { x: 140, y: 0 }, "out"),
		);

		expect(vertexAt(next, 1)).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: -20, y: 0 },
		});
		expect(next.commitVersion).toBe(4);
	});

	it("changes nothing on a click", () => {
		const state = makeState(LINED_UP);
		expect(
			handler.handle(state, makeEvent("click", { x: 140, y: 0 }, "out")),
		).toBe(state);
	});
});
