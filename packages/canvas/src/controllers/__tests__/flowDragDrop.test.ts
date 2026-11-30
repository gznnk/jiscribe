import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { FlowState } from "../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState, FlowDropTarget } from "../CanvasTypes";
import { createTestState } from "../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../reducer/CanvasActions";
import { createCanvasReducer } from "../reducer/canvasReducer";
import { createTestRegistries } from "../registries/createCanvasRegistries";
import { selectionOf } from "../selection/__tests__/support/selectionOf";
import { createMultiSelectGroup } from "../selection/readers/createMultiSelectGroup";
import {
	readDragStartExtra,
	withDragStartExtra,
} from "../utils/dragStartExtras";
import { FLOW_DRAG_FACTS_KEY, resolveFlowDropTarget } from "../utils/flowDrop";

/**
 * Dragging objects into a flow, out of one and to another place in one: the target a
 * move drag finds under the pointer, what the flows do while it lasts, and what the
 * release writes, driven through the reducer as the pointer would.
 */

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);

const FLOW = { x: 100, y: 100, width: 400, padding: 20, gap: 10 };

const rect = (
	id: string,
	x = 0,
	y = 0,
	extra: Record<string, unknown> = {},
) => ({
	id,
	type: "rect",
	x,
	y,
	width: 100,
	height: 40,
	...extra,
});

/**
 * flow-1 stacks rect-a, rect-b and rect-c; flow-2 (empty) sits to the right; the
 * root holds rect-out, and group-turned (a group turned by 30°) below.
 */
const flowDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				...FLOW,
				children: [rect("rect-a"), rect("rect-b"), rect("rect-c")],
			},
			{ id: "flow-2", type: "flow", x: 700, y: 100, width: 300, children: [] },
			rect("rect-out", 100, 500),
			{
				id: "group-turned",
				type: "group",
				rotation: 30,
				children: [rect("rect-g1", 600, 500), rect("rect-g2", 720, 500)],
			},
		],
	}) as unknown as CanvasDoc;

const withSelection = (ids: string[]): CanvasControllerState => {
	const state = createTestState(flowDoc());
	return {
		...state,
		selection: selectionOf(ids),
		multiSelectGroup: createMultiSelectGroup(ids, state.objects, registries),
	};
};

type Frame = { cx: number; cy: number; width: number; height: number };
const frameOf = (state: CanvasControllerState, id: string): Frame =>
	state.objects[id] as unknown as Frame;
const topOf = (state: CanvasControllerState, id: string): number =>
	frameOf(state, id).cy - frameOf(state, id).height / 2;
const leftOf = (state: CanvasControllerState, id: string): number =>
	frameOf(state, id).cx - frameOf(state, id).width / 2;
const childIdsOf = (state: CanvasControllerState, flowId: string): string[] =>
	(state.objects[flowId] as FlowState).childIds;

type Mods = { shift?: boolean; alt?: boolean; ctrl?: boolean };

/** One gesture of a drag on `targetId` pressed at `start`, the pointer now at `pointer`. */
const gesture = (
	type: "dragStart" | "drag" | "dragEnd",
	targetId: string,
	start: Point,
	pointer: Point,
	{ shift = false, alt = false, ctrl = true }: Mods = {},
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			targetKind: "object",
			targetId,
			start,
			last: pointer,
			clientLast: pointer,
			delta: { x: pointer.x - start.x, y: pointer.y - start.y },
			clientDelta: { x: pointer.x - start.x, y: pointer.y - start.y },
			// Ctrl, held unless a test says otherwise, keeps the snapping out of the
			// measured positions.
			mods: { shift, alt, ctrl, meta: false },
		},
	}) as unknown as CanvasAction;

const centerOf = (state: CanvasControllerState, id: string): Point => ({
	x: frameOf(state, id).cx,
	y: frameOf(state, id).cy,
});

/** A drag of `targetId` (already selected) from its centre to `pointer`, held before the release. */
const dragTo = (
	state: CanvasControllerState,
	targetId: string,
	pointer: Point,
	mods: Mods = {},
) => {
	const start = centerOf(state, targetId);
	const started = reducer(
		state,
		gesture("dragStart", targetId, start, { x: start.x + 1, y: start.y }, mods),
	);
	const held = reducer(
		started,
		gesture("drag", targetId, start, pointer, mods),
	);
	return {
		held,
		release: (releaseMods: Mods = mods) =>
			reducer(held, gesture("dragEnd", targetId, start, pointer, releaseMods)),
	};
};

const targetOf = (state: CanvasControllerState): FlowDropTarget | null =>
	state.drag?.kind === "move" ? (state.drag.flowDrop?.target ?? null) : null;

describe("the drop target of a move drag", () => {
	it("is the flow under the pointer, at the place before the first child whose middle is below it", () => {
		const state = withSelection(["rect-out"]);
		const rectB = centerOf(state, "rect-b");

		const { held } = dragTo(state, "rect-out", { x: rectB.x, y: rectB.y - 5 });

		expect(targetOf(held)).toMatchObject({ flowId: "flow-1", index: 1 });
		// Halfway in the gap between rect-a and rect-b.
		expect(targetOf(held)?.lineY).toBeCloseTo(
			(topOf(state, "rect-a") +
				frameOf(state, "rect-a").height +
				topOf(state, "rect-b")) /
				2,
			9,
		);
	});

	it("is the top of the flow above its first child's middle, and its end below the last", () => {
		const state = withSelection(["rect-out"]);

		const atTop = dragTo(state, "rect-out", { x: 300, y: 105 }).held;
		const atEnd = dragTo(state, "rect-out", {
			x: 300,
			y: centerOf(state, "rect-c").y + 15,
		}).held;

		expect(targetOf(atTop)?.index).toBe(0);
		expect(targetOf(atEnd)?.index).toBe(3);
	});

	it("is the inner top edge of an empty flow", () => {
		const state = withSelection(["rect-out"]);

		const { held } = dragTo(state, "rect-out", { x: 800, y: 130 });

		expect(targetOf(held)).toMatchObject({
			flowId: "flow-2",
			index: 0,
			lineY: 100 + 24,
		});
	});

	it("counts a flow's children without the one being dragged", () => {
		const state = withSelection(["rect-a"]);

		const { held } = dragTo(state, "rect-a", {
			x: 300,
			y: centerOf(state, "rect-c").y + 15,
		});

		expect(targetOf(held)?.index).toBe(2);
	});

	it("is none outside every flow, with Alt held, and for a turned group", () => {
		const outside = dragTo(withSelection(["rect-out"]), "rect-out", {
			x: 300,
			y: 700,
		}).held;
		const withAlt = dragTo(
			withSelection(["rect-out"]),
			"rect-out",
			{ x: 300, y: 150 },
			{ alt: true },
		).held;
		const turned = dragTo(withSelection(["group-turned"]), "group-turned", {
			x: 300,
			y: 150,
		}).held;

		expect(targetOf(outside)).toBeNull();
		expect(targetOf(withAlt)).toBeNull();
		expect(targetOf(turned)).toBeNull();
		// A frame of a shape at the root outside every flow carries no drop target.
		expect(
			outside.drag?.kind === "move" ? outside.drag.flowDrop : "not a move",
		).toBeUndefined();
	});

	it("is the front-most of two flows the pointer is over", () => {
		const doc = flowDoc();
		const overlapping = {
			...doc,
			root: [
				...doc.root,
				{
					id: "flow-3",
					type: "flow",
					x: 150,
					y: 120,
					width: 200,
					children: [],
				},
			],
		} as unknown as CanvasDoc;
		const state = createTestState(overlapping, {
			selection: selectionOf(["rect-out"]),
		});

		const { held } = dragTo(state, "rect-out", { x: 200, y: 140 });

		expect(targetOf(held)?.flowId).toBe("flow-3");
	});

	it("follows the pointer under an axis lock that keeps the shape outside the flow", () => {
		const state = withSelection(["rect-out"]);
		const start = centerOf(state, "rect-out");

		// Mostly upward, locking the shape to the vertical through x 150; the pointer
		// strays into the flow while the shape stays left of it… and above where it began.
		const { held } = dragTo(
			state,
			"rect-out",
			{ x: start.x + 120, y: start.y - 340 },
			{ shift: true },
		);

		expect(leftOf(held, "rect-out")).toBe(leftOf(state, "rect-out"));
		expect(targetOf(held)?.flowId).toBe("flow-1");
	});
});

describe("the snap of a move drag", () => {
	it("is off while the drag has a flow to drop into, and on again outside it", () => {
		const state = withSelection(["rect-out"]);
		const rectB = centerOf(state, "rect-b");
		// rect-out's left edge lands 3 px right of the flow's children's left edges,
		// within the snap's reach of them.
		const pointer = { x: rectB.x + 3, y: rectB.y - 5 };
		const rawLeft =
			leftOf(state, "rect-out") + pointer.x - centerOf(state, "rect-out").x;

		const over = dragTo(state, "rect-out", pointer, { ctrl: false }).held;
		const withAlt = dragTo(state, "rect-out", pointer, {
			ctrl: false,
			alt: true,
		}).held;

		expect(targetOf(over)?.flowId).toBe("flow-1");
		expect(leftOf(over, "rect-out")).toBeCloseTo(rawLeft, 9);
		expect(over.drag?.kind === "move" && over.drag.snapFeedback).toEqual({
			x: [],
			y: [],
		});
		// Without a target the same drag snaps onto the children's left edges.
		expect(targetOf(withAlt)).toBeNull();
		expect(leftOf(withAlt, "rect-out")).toBeCloseTo(leftOf(state, "rect-a"), 9);
	});
});

describe("what a move drag settles at its start", () => {
	it("is read off the drag on every frame rather than from the selection again", () => {
		const state = withSelection(["rect-out"]);
		const rectB = centerOf(state, "rect-b");
		const start = centerOf(state, "rect-out");
		const started = reducer(
			state,
			gesture("dragStart", "rect-out", start, { x: start.x + 1, y: start.y }),
		);
		const facts = readDragStartExtra(
			started.drag?.startSnapshot,
			FLOW_DRAG_FACTS_KEY,
		);
		if (facts === undefined) {
			throw new Error("expected a move drag that settled its flow facts");
		}
		expect(facts.isMovedStackable).toBe(true);
		const pointer = { x: rectB.x, y: rectB.y - 5 };

		// The same selection, the drag's settled values flipped: the frame follows them.
		const unstackable = reducer(
			withDragStartExtra(started, FLOW_DRAG_FACTS_KEY, {
				...facts,
				isMovedStackable: false,
			}),
			gesture("drag", "rect-out", start, pointer),
		);
		// A blocked selection always holds a flow's child.
		const blocked = reducer(
			withDragStartExtra(started, FLOW_DRAG_FACTS_KEY, {
				...facts,
				selectionKind: "blocked",
				holdsFlowChild: true,
			}),
			gesture("drag", "rect-out", start, pointer),
		);

		expect(targetOf(unstackable)).toBeNull();
		expect(blocked.objects).toBe(started.objects);
	});

	it("leaves a drag on a canvas with no flow without looking at what it moves", () => {
		const objects = new Proxy(
			{},
			{
				get: () => {
					throw new Error("read an object");
				},
			},
		);

		expect(
			resolveFlowDropTarget({
				pointer: { x: 0, y: 0 },
				isAltHeld: false,
				flowIds: [],
				movedIds: ["rect-out"],
				isMovedStackable: true,
				objects,
			}),
		).toBeNull();
	});
});

describe("the drop target under an axis lock", () => {
	it("is decided again on a frame the lock leaves the shapes where they were", () => {
		const state = withSelection(["rect-out"]);
		const start = centerOf(state, "rect-out");
		const shift = { shift: true };
		const started = reducer(
			state,
			gesture(
				"dragStart",
				"rect-out",
				start,
				{ x: start.x, y: start.y - 1 },
				shift,
			),
		);
		// Locked to the vertical: both frames move the shape by the same delta, the
		// pointer first left of the flow and then over it.
		const outside = reducer(
			started,
			gesture("drag", "rect-out", start, { x: 90, y: 200 }, shift),
		);
		const over = reducer(
			outside,
			gesture("drag", "rect-out", start, { x: 150, y: 200 }, shift),
		);

		expect(over.objects).toBe(outside.objects);
		expect(targetOf(outside)).toBeNull();
		expect(targetOf(over)?.flowId).toBe("flow-1");
	});
});

describe("a move drag that may drop into a flow", () => {
	it("leaves the flow the child came out of as it was until the release", () => {
		const state = withSelection(["rect-a"]);

		const { held } = dragTo(state, "rect-a", { x: 300, y: 700 });

		// The dragged child follows the pointer; the rest stay put, the place empty.
		expect(topOf(held, "rect-a")).toBeGreaterThan(600);
		expect(held.objects["rect-b"]).toBe(state.objects["rect-b"]);
		expect(held.objects["flow-1"]).toBe(state.objects["flow-1"]);
	});

	it("drops children of two flows together into a third place", () => {
		const doc = flowDoc();
		const withThirdFlow = {
			...doc,
			root: [
				...doc.root,
				{
					id: "flow-3",
					type: "flow",
					x: 100,
					y: 900,
					width: 300,
					children: [rect("rect-d")],
				},
			],
		} as unknown as CanvasDoc;
		const base = createTestState(withThirdFlow);
		const ids = ["rect-a", "rect-d"];
		const state: CanvasControllerState = {
			...base,
			selection: selectionOf(ids),
			multiSelectGroup: createMultiSelectGroup(ids, base.objects, registries),
		};

		const intoFlow2 = dragTo(state, "rect-a", { x: 800, y: 130 }).release();
		const outside = dragTo(state, "rect-a", { x: 1200, y: 600 }).release();

		expect(childIdsOf(intoFlow2, "flow-1")).toEqual(["rect-b", "rect-c"]);
		expect(childIdsOf(intoFlow2, "flow-3")).toEqual([]);
		expect(childIdsOf(intoFlow2, "flow-2")).toEqual(["rect-a", "rect-d"]);
		expect(childIdsOf(outside, "flow-1")).toEqual(["rect-b", "rect-c"]);
		expect(childIdsOf(outside, "flow-3")).toEqual([]);
		expect(outside.rootIds.slice(-2)).toEqual(["rect-a", "rect-d"]);
	});

	it("moves nothing when a flow's child is dragged with a shape inside a group", () => {
		const state = withSelection(["rect-a", "rect-g1"]);

		const { held } = dragTo(state, "rect-a", { x: 300, y: 700 });

		expect(held.objects["rect-a"]).toBe(state.objects["rect-a"]);
		expect(held.objects["rect-g1"]).toBe(state.objects["rect-g1"]);
	});
});

describe("the release of a move drag", () => {
	it("puts a root object into the flow at the insertion line, pushing what follows down", () => {
		const state = withSelection(["rect-out"]);
		const rectB = centerOf(state, "rect-b");

		const released = dragTo(state, "rect-out", {
			x: rectB.x,
			y: rectB.y - 5,
		}).release();

		expect(childIdsOf(released, "flow-1")).toEqual([
			"rect-a",
			"rect-out",
			"rect-b",
			"rect-c",
		]);
		expect(released.rootIds).not.toContain("rect-out");
		expect(released.objects["rect-out"].parentId).toBe("flow-1");
		expect(topOf(released, "rect-b")).toBeGreaterThan(topOf(state, "rect-b"));
		expect(released.commitVersion).toBe(state.commitVersion + 1);
		expect(released.history.past).toHaveLength(state.history.past.length + 1);
	});

	it("reorders a child within its flow", () => {
		const state = withSelection(["rect-a"]);

		const released = dragTo(state, "rect-a", {
			x: 300,
			y: centerOf(state, "rect-c").y + 15,
		}).release();

		expect(childIdsOf(released, "flow-1")).toEqual([
			"rect-b",
			"rect-c",
			"rect-a",
		]);
		expect(topOf(released, "rect-b")).toBeCloseTo(topOf(state, "rect-a"), 9);
	});

	it("moves a child from one flow into another", () => {
		const state = withSelection(["rect-b"]);

		const released = dragTo(state, "rect-b", { x: 800, y: 130 }).release();

		expect(childIdsOf(released, "flow-1")).toEqual(["rect-a", "rect-c"]);
		expect(childIdsOf(released, "flow-2")).toEqual(["rect-b"]);
		expect(released.objects["rect-b"].parentId).toBe("flow-2");
	});

	it("takes a child out to the front of the root where it is let go, raising what followed it", () => {
		const state = withSelection(["rect-a"]);
		const start = centerOf(state, "rect-a");

		const released = dragTo(state, "rect-a", { x: start.x, y: 700 }).release();

		expect(childIdsOf(released, "flow-1")).toEqual(["rect-b", "rect-c"]);
		expect(released.rootIds.at(-1)).toBe("rect-a");
		expect(released.objects["rect-a"].parentId).toBeUndefined();
		expect(frameOf(released, "rect-a").cy).toBeCloseTo(700, 9);
		expect(topOf(released, "rect-b")).toBeCloseTo(topOf(state, "rect-a"), 9);
	});

	it("moves a root object dropped outside every flow as before", () => {
		const state = withSelection(["rect-out"]);

		const released = dragTo(state, "rect-out", { x: 300, y: 800 }).release();

		expect(released.rootIds).toEqual(state.rootIds);
		expect(frameOf(released, "rect-out").cy).toBeCloseTo(800, 9);
	});

	it("drops onto a flow with Alt held as a free move, over the flow", () => {
		const state = withSelection(["rect-out"]);

		const released = dragTo(
			state,
			"rect-out",
			{ x: 300, y: 150 },
			{ alt: true },
		).release();

		expect(released.objects["rect-out"].parentId).toBeUndefined();
		expect(childIdsOf(released, "flow-1")).toEqual([
			"rect-a",
			"rect-b",
			"rect-c",
		]);
		expect(frameOf(released, "rect-out").cy).toBeCloseTo(150, 9);
	});

	it("puts several objects in together, top to bottom by where they were let go, the frame fitted to where they settle", () => {
		const state = withSelection(["rect-out", "rect-c"]);
		const rectA = centerOf(state, "rect-a");

		const released = dragTo(state, "rect-out", {
			x: rectA.x,
			y: rectA.y - 5,
		}).release();

		// rect-c was let go above rect-out, which the drag moved by the same delta.
		expect(childIdsOf(released, "flow-1")).toEqual([
			"rect-c",
			"rect-out",
			"rect-a",
			"rect-b",
		]);
		const frame = released.multiSelectGroup as unknown as Frame;
		expect(frame.cy - frame.height / 2).toBeCloseTo(
			topOf(released, "rect-c"),
			9,
		);
		expect(frame.cy + frame.height / 2).toBeCloseTo(
			topOf(released, "rect-out") + frameOf(released, "rect-out").height,
			9,
		);
	});

	it("changes and records nothing for a child let go back at its own place", () => {
		const state = withSelection(["rect-b"]);
		const rectB = centerOf(state, "rect-b");

		const released = dragTo(state, "rect-b", {
			x: rectB.x + 30,
			y: rectB.y + 2,
		}).release();

		expect(released.objects).toBe(state.objects);
		expect(released.commitVersion).toBe(state.commitVersion);
		expect(released.history).toBe(state.history);
	});

	it("is undone in one step, parents, stack and places with it", () => {
		const state = withSelection(["rect-out"]);
		const rectB = centerOf(state, "rect-b");
		const released = dragTo(state, "rect-out", {
			x: rectB.x,
			y: rectB.y - 5,
		}).release();

		const undone = reducer(released, { type: "COMMAND", commandId: "undo" });

		expect(undone.rootIds).toEqual(state.rootIds);
		expect(childIdsOf(undone, "flow-1")).toEqual([
			"rect-a",
			"rect-b",
			"rect-c",
		]);
		expect(undone.objects["rect-out"]).toEqual(state.objects["rect-out"]);
		expect(topOf(undone, "rect-b")).toBe(topOf(state, "rect-b"));
	});
});

describe("the object handler's routing of a move drag", () => {
	it("settles the selection before the flow facts, so a flow's child grabbed unselected goes to the flow handler from the first frame", () => {
		const state = createTestState(flowDoc());
		const start = centerOf(state, "rect-a");

		const started = reducer(
			state,
			gesture("dragStart", "rect-a", start, { x: 300, y: 700 }),
		);

		expect(started.selection.objectIds).toEqual(["rect-a"]);
		expect(
			readDragStartExtra(started.drag?.startSnapshot, FLOW_DRAG_FACTS_KEY)
				?.holdsFlowChild,
		).toBe(true);
		// Only the flow handler writes a drop onto the detail; the target is none
		// outside every flow.
		expect(
			started.drag?.kind === "move" ? started.drag.flowDrop : undefined,
		).toEqual({ target: null });
	});

	it("leaves a drag of a shape at the root outside every flow to the plain move", () => {
		const state = withSelection(["rect-out"]);

		const { held } = dragTo(state, "rect-out", { x: 300, y: 700 });

		expect(frameOf(held, "rect-out").cy).toBeCloseTo(700, 9);
		expect(
			held.drag?.kind === "move" ? held.drag.flowDrop : "not a move",
		).toBeUndefined();
	});
});

describe("a move drag that goes in and out of a flow", () => {
	it("drops the target on a frame an axis lock keeps the shapes still but takes the pointer off the flow", () => {
		const state = withSelection(["rect-out"]);
		const start = centerOf(state, "rect-out");
		const shift = { shift: true };
		const started = reducer(
			state,
			gesture(
				"dragStart",
				"rect-out",
				start,
				{ x: start.x, y: start.y - 1 },
				shift,
			),
		);
		// Locked to the vertical: both frames move the shape by the same delta, the
		// pointer first over the flow and then left of it.
		const over = reducer(
			started,
			gesture("drag", "rect-out", start, { x: 150, y: 200 }, shift),
		);
		const outside = reducer(
			over,
			gesture("drag", "rect-out", start, { x: 90, y: 200 }, shift),
		);

		expect(outside.objects).toBe(over.objects);
		expect(targetOf(over)?.flowId).toBe("flow-1");
		expect(
			outside.drag?.kind === "move" ? outside.drag.flowDrop : "not a move",
		).toBeUndefined();
	});

	it("ends as one that stayed over it, the frames outside carrying no drop", () => {
		const state = withSelection(["rect-out"]);
		const start = centerOf(state, "rect-out");
		const rectB = centerOf(state, "rect-b");
		const over = { x: rectB.x, y: rectB.y - 5 };
		const outside = { x: 300, y: 700 };

		const started = reducer(
			state,
			gesture("dragStart", "rect-out", start, { x: start.x + 1, y: start.y }),
		);
		const frames = [outside, over, outside, over].reduce<
			CanvasControllerState[]
		>(
			(states, pointer) => [
				...states,
				reducer(states.at(-1)!, gesture("drag", "rect-out", start, pointer)),
			],
			[started],
		);
		const released = reducer(
			frames.at(-1)!,
			gesture("dragEnd", "rect-out", start, over),
		);
		const direct = dragTo(state, "rect-out", over).release();

		expect(targetOf(frames[1])).toBeNull();
		expect(
			frames[3].drag?.kind === "move" ? frames[3].drag.flowDrop : "not a move",
		).toBeUndefined();
		expect(targetOf(frames[4])?.index).toBe(1);
		expect(childIdsOf(released, "flow-1")).toEqual(
			childIdsOf(direct, "flow-1"),
		);
		expect(released.objects).toEqual(direct.objects);
		expect(released.history.past).toHaveLength(state.history.past.length + 1);
	});
});

describe("the release of a move drag outside every flow", () => {
	it("moves and records nothing for a selection that moves nothing", () => {
		const state = withSelection(["rect-a", "rect-g1"]);

		const released = dragTo(state, "rect-a", { x: 300, y: 700 }).release();

		expect(released.objects).toEqual(state.objects);
		expect(released.commitVersion).toBe(state.commitVersion);
		expect(released.history.past).toHaveLength(state.history.past.length);
	});

	it("takes a flow's child out, dragged with something no flow stacks", () => {
		const state = withSelection(["rect-a", "group-turned"]);

		const released = dragTo(state, "rect-a", { x: 300, y: 700 }).release();

		expect(released.objects["rect-a"].parentId).toBeUndefined();
		expect(childIdsOf(released, "flow-1")).toEqual(["rect-b", "rect-c"]);
		expect(released.rootIds).toContain("rect-a");
	});
});

describe("a move drag whose release is the first frame over a flow", () => {
	it("puts the selection in, the frame fitted to where they settle", () => {
		const doc = flowDoc();
		const withSecondRect = {
			...doc,
			root: [...doc.root, rect("rect-out-2", 300, 500)],
		} as unknown as CanvasDoc;
		const base = createTestState(withSecondRect);
		const ids = ["rect-out", "rect-out-2"];
		const state: CanvasControllerState = {
			...base,
			selection: selectionOf(ids),
			multiSelectGroup: createMultiSelectGroup(ids, base.objects, registries),
		};
		const start = centerOf(state, "rect-out");
		const rectB = centerOf(state, "rect-b");

		const started = reducer(
			state,
			gesture("dragStart", "rect-out", start, { x: start.x + 1, y: start.y }),
		);
		const outside = reducer(
			started,
			gesture("drag", "rect-out", start, { x: 300, y: 700 }),
		);
		const released = reducer(
			outside,
			gesture("dragEnd", "rect-out", start, { x: rectB.x, y: rectB.y - 5 }),
		);

		expect(targetOf(outside)).toBeNull();
		expect(childIdsOf(released, "flow-1")).toEqual([
			"rect-a",
			"rect-out",
			"rect-out-2",
			"rect-b",
			"rect-c",
		]);
		const frame = released.multiSelectGroup as unknown as Frame;
		expect(frame.cy - frame.height / 2).toBeCloseTo(
			topOf(released, "rect-out"),
			9,
		);
		expect(frame.cy + frame.height / 2).toBeCloseTo(
			topOf(released, "rect-out-2") + frameOf(released, "rect-out-2").height,
			9,
		);
	});
});
