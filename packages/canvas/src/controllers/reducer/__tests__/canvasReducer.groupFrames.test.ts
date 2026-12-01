import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc } from "./support/fixtures";
import { vertexPart } from "../../../rendering/objects/utils/partAddress";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";

/**
 * The group's frame settle step (groupFrameSettleStep) as the reducer runs it:
 * a drag leaves the frames above what it moves as they were until it is
 * released, and every other edit fits them in the same transition.
 */

const reducer = createCanvasReducer(createTestRegistries());

const dispatch = (
	state: CanvasControllerState,
	...actions: CanvasAction[]
): CanvasControllerState => actions.reduce(reducer, state);

/** g1 holding r1, r2 (40 x 40 each, on y 0..40) and the polyline p1 below them. */
const groupDoc: CanvasDoc = {
	version: 1,
	root: [
		{
			id: "g1",
			type: "group",
			children: [
				rectDoc("r1", 0, 0, 40),
				rectDoc("r2", 100, 0, 40),
				{
					id: "p1",
					type: "polyline",
					points: [
						{ x: 0, y: 100 },
						{ x: 40, y: 100 },
					],
				},
			],
		},
	],
} as unknown as CanvasDoc;

type Edges = { left: number; right: number; top: number; bottom: number };

/** Where a frame object's edges lie. */
const edgesOf = (state: CanvasControllerState, id: string): Edges => {
	const { cx, cy, width, height } = state.objects[id] as unknown as {
		cx: number;
		cy: number;
		width: number;
		height: number;
	};
	return {
		left: cx - width / 2,
		right: cx + width / 2,
		top: cy - height / 2,
		bottom: cy + height / 2,
	};
};

const NO_MODS = { shift: false, alt: false, ctrl: false, meta: false };

/** A drag gesture from `start` to `last`; Ctrl keeps snapping out of it. */
const drag = (
	type: "dragStart" | "drag" | "dragEnd",
	target: Record<string, unknown>,
	start: { x: number; y: number },
	last: { x: number; y: number },
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			...target,
			start,
			last,
			clientLast: last,
			delta: { x: last.x - start.x, y: last.y - start.y },
			clientDelta: { x: last.x - start.x, y: last.y - start.y },
			mods: { ...NO_MODS, ctrl: true },
		},
	}) as unknown as CanvasAction;

/** dragStart, one frame to `last`, and the release there, each state kept. */
const dragThrough = (
	state: CanvasControllerState,
	target: Record<string, unknown>,
	start: { x: number; y: number },
	last: { x: number; y: number },
) => {
	const started = dispatch(state, drag("dragStart", target, start, start));
	const dragged = dispatch(started, drag("drag", target, start, last));
	const released = dispatch(dragged, drag("dragEnd", target, start, last));
	return { dragged, released };
};

describe("canvasReducer: group frames", () => {
	const loaded = createTestState(groupDoc);
	const loadedEdges = edgesOf(loaded, "g1");

	it("starts from the frame the document loads with", () => {
		expect(loadedEdges).toEqual({ left: 0, right: 140, top: 0, bottom: 100 });
	});

	it("holds the frame through a move drag and fits it on release", () => {
		const { dragged, released } = dragThrough(
			{ ...loaded, selection: selectionOf(["r1"]) },
			{ targetKind: "object", targetId: "r1" },
			{ x: 20, y: 20 },
			{ x: -30, y: 20 },
		);

		expect(edgesOf(dragged, "r1").left).toBe(-50);
		expect(dragged.objects.g1).toBe(loaded.objects.g1);
		expect(edgesOf(released, "g1")).toEqual({ ...loadedEdges, left: -50 });
	});

	it("holds the frame through a resize drag and fits it on release", () => {
		const { dragged, released } = dragThrough(
			{ ...loaded, selection: selectionOf(["r2"]) },
			{
				targetKind: "control",
				targetId: "transform",
				targetAction: "resize:bottomRight",
			},
			{ x: 140, y: 40 },
			{ x: 200, y: 40 },
		);

		expect(edgesOf(dragged, "r2").right).toBe(200);
		expect(dragged.objects.g1).toBe(loaded.objects.g1);
		expect(edgesOf(released, "g1")).toEqual({ ...loadedEdges, right: 200 });
	});

	it("holds the frame through a vertex drag and fits it on release", () => {
		const { dragged, released } = dragThrough(
			{ ...loaded, selection: selectionOf(["p1"]) },
			{ targetKind: "control", targetId: "p1", targetPart: vertexPart(1) },
			{ x: 40, y: 100 },
			{ x: 40, y: 200 },
		);

		expect(dragged.objects.g1).toBe(loaded.objects.g1);
		expect(edgesOf(released, "g1")).toEqual({ ...loadedEdges, bottom: 200 });
	});

	it("fits the frame in the transition of a command, and undo and redo bring each back", () => {
		const nudged = dispatch(
			{ ...loaded, selection: selectionOf(["r2"]) },
			{ type: "COMMAND", commandId: "move-right" },
		);
		const nudgedRight = edgesOf(nudged, "r2").right;
		expect(nudgedRight).toBeGreaterThan(140);
		expect(edgesOf(nudged, "g1")).toEqual({
			...loadedEdges,
			right: nudgedRight,
		});
		// The entry is recorded from the settled state.
		expect(nudged.history.present.source.objects).toBe(nudged.objects);

		const undone = dispatch(nudged, { type: "COMMAND", commandId: "undo" });
		expect(edgesOf(undone, "g1")).toEqual(loadedEdges);
		expect(undone.objects).toBe(undone.history.present.source.objects);

		const redone = dispatch(undone, { type: "COMMAND", commandId: "redo" });
		expect(edgesOf(redone, "g1").right).toBe(nudgedRight);
		expect(redone.objects).toBe(redone.history.present.source.objects);
	});

	it("fits the frame to what a deletion leaves, the deleted object's group named by its previous parent", () => {
		const deleted = dispatch(
			{ ...loaded, selection: selectionOf(["r2"]) },
			{ type: "COMMAND", commandId: "delete" },
		);

		expect(edgesOf(deleted, "g1")).toEqual({ ...loadedEdges, right: 40 });
	});

	it("fits the group above one a deletion dissolved", () => {
		const nestedDoc: CanvasDoc = {
			version: 1,
			root: [
				{
					id: "outer",
					type: "group",
					children: [
						{
							id: "inner",
							type: "group",
							children: [rectDoc("r1", 0, 0, 40), rectDoc("r2", 100, 0, 40)],
						},
						rectDoc("r3", 0, 60, 40),
					],
				},
			],
		} as unknown as CanvasDoc;

		const deleted = dispatch(
			createTestState(nestedDoc, { selection: selectionOf(["r2"]) }),
			{ type: "COMMAND", commandId: "delete" },
		);

		expect(deleted.objects.inner).toBeUndefined();
		expect(edgesOf(deleted, "outer")).toEqual({
			left: 0,
			right: 40,
			top: 0,
			bottom: 100,
		});
	});
});
