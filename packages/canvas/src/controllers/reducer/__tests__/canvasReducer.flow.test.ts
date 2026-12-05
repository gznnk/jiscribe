import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc } from "./support/fixtures";
import { canvasToDoc } from "../../../states/canvas/CanvasMapper";
import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import { flowPlacementSettleStep } from "../../settle/steps/flowPlacementSettleStep";
import { createFlowDraftPlacement } from "../../utils/createFlowDraftPlacement";
import { graftTextEditDraft } from "../../utils/graftTextEditDraft";
import { readAllowedSelectionTransforms } from "../../utils/readAllowedSelectionTransforms";
import { resolveDocSnapshot } from "../../utils/resolveDocSnapshot";
import type { CanvasAction } from "../CanvasActions";
import { createCanvasReducer } from "../canvasReducer";
import { createInitialControllerState } from "../createInitialControllerState";

/**
 * A flow on the canvas as the reducer runs it: laid out on load, after every
 * edit that reaches what it holds, on the release of a drag of a child, and on
 * every frame of a drag of its own width.
 */

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);

const dispatch = (
	state: CanvasControllerState,
	...actions: CanvasAction[]
): CanvasControllerState => actions.reduce(reducer, state);

// The flow is 300 wide at (0, 0), default padding 24 and gap 16: the room inside
// runs from x 24 to 276, and the first child's top is at y 24.
const INNER_LEFT = 24;
const INNER_RIGHT = 276;
const CONTENT_TOP = 24;
const GAP = 16;
const PADDING = 24;

/**
 * Flow `f` holding, top to bottom, the text `t`, the figure `a` (40 high, holding
 * `a1`), the figure `g` (60 high, holding `g1` and `g2`) and the text `b`, shifted to
 * x 100. Every y is 0, for the layout to decide.
 */
const flowDoc = {
	version: 1,
	root: [
		{
			id: "f",
			type: "flow",
			x: 0,
			y: 0,
			width: 300,
			children: [
				{ id: "t", type: "text", x: 0, y: 0, text: "Heading" },
				{
					id: "a",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: 40,
					children: [rectDoc("a1", 40, 10, 20)],
				},
				{
					id: "g",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: 60,
					children: [rectDoc("g1", 40, 0, 20), rectDoc("g2", 80, 10, 20)],
				},
				{ id: "b", type: "text", x: 100, y: 0, text: "Body" },
			],
		},
		rectDoc("outside", 400, 0, 40),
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

const objectTarget = (id: string) => ({ targetKind: "object", targetId: id });

const RESIZE_BOTTOM = {
	targetKind: "control",
	targetId: "transform",
	targetAction: "resize:bottomCenter",
};

const RESIZE_RIGHT = {
	targetKind: "control",
	targetId: "transform",
	targetAction: "resize:rightCenter",
};

const loaded = createTestState(flowDoc);
const selecting = (ids: string[]) =>
	createTestState(flowDoc, { selection: selectionOf(ids) });
const run = (state: CanvasControllerState, commandId: string) =>
	dispatch(state, { type: "COMMAND", commandId });
const flowOf = (state: CanvasControllerState) =>
	state.objects.f as unknown as FlowState;

/** The top of each child's box, in order, and the flow's bottom. */
const expectStacked = (state: CanvasControllerState): void => {
	expect(edgesOf(state, "t").top).toBe(CONTENT_TOP);
	expect(edgesOf(state, "a").top).toBe(edgesOf(state, "t").bottom + GAP);
	expect(edgesOf(state, "g").top).toBe(edgesOf(state, "a").bottom + GAP);
	expect(edgesOf(state, "b").top).toBe(edgesOf(state, "g").bottom + GAP);
	expect(edgesOf(state, "f").bottom).toBe(edgesOf(state, "b").bottom + PADDING);
};

describe("canvasReducer: flow on load", () => {
	it("stacks the children from the top, each across the room inside", () => {
		expectStacked(loaded);
		for (const id of ["t", "a", "g", "b"]) {
			expect(edgesOf(loaded, id)).toMatchObject({
				left: INNER_LEFT,
				right: INNER_RIGHT,
			});
		}
		expect(edgesOf(loaded, "g2").left - edgesOf(loaded, "g1").left).toBe(40);
		expect(edgesOf(loaded, "a1").top - edgesOf(loaded, "a").top).toBe(10);
	});

	it("reads back what it writes unchanged", () => {
		const saved = canvasToDoc(loaded, registries.objectMapper);
		const reloaded = createInitialControllerState(saved, registries);
		expect(reloaded.objects).toEqual(loaded.objects);
		expect(canvasToDoc(reloaded, registries.objectMapper)).toEqual(saved);
	});

	it("hands the host back the doc it passed, so opening asks for no save", () => {
		expect(
			resolveDocSnapshot(loaded.history.present, registries.objectMapper),
		).toBe(flowDoc);
	});
});

describe("flowPlacementSettleStep", () => {
	it("returns the very state when the flows are laid out already", () => {
		const settle = (previousState: CanvasControllerState) =>
			flowPlacementSettleStep.settle(loaded, {
				previousState,
				transitionResult: loaded,
				registries,
				forceRemeasure: false,
			});
		expect(settle(loaded)).toBe(loaded);
		// Against a state differing in every object, it still finds nothing to move.
		expect(settle(createTestState(flowDoc))).toBe(loaded);
	});

	it("lays the flow out again when the text is measured again", () => {
		const stale = createTestState(flowDoc, {
			objects: {
				...loaded.objects,
				t: { ...loaded.objects.t, height: 4 } as never,
			},
		});
		const remeasured = dispatch(stale, { type: "REMEASURE_TEXT" });
		expectStacked(remeasured);
		expect(edgesOf(remeasured, "b")).toEqual(edgesOf(loaded, "b"));
	});

	it("returns the very state without reading every object when no root is a flow", () => {
		const noFlow = createTestState({
			version: 1,
			root: [rectDoc("a", 0, 0, 40), rectDoc("b", 100, 0, 40)],
		} as unknown as CanvasDoc);
		let enumerations = 0;
		const objects = new Proxy(
			{ ...noFlow.objects, a: { ...noFlow.objects.a, cx: 60 } as never },
			{
				ownKeys: (target) => {
					enumerations += 1;
					return Reflect.ownKeys(target);
				},
			},
		);
		const edited = { ...noFlow, objects };
		expect(
			flowPlacementSettleStep.settle(edited, {
				previousState: noFlow,
				transitionResult: edited,
				registries,
				forceRemeasure: false,
			}),
		).toBe(edited);
		expect(enumerations).toBe(0);
	});
});

describe("canvasReducer: dragging a flow and what it holds", () => {
	it("carries the children with the flow, keeping their offsets", () => {
		const { released } = dragThrough(
			selecting(["f"]),
			objectTarget("f"),
			{ x: 150, y: 10 },
			{ x: 200, y: 80 },
		);
		for (const id of ["f", "t", "a", "a1", "g", "g1", "g2", "b"]) {
			const before = edgesOf(loaded, id);
			const after = edgesOf(released, id);
			expect([after.left - before.left, after.top - before.top]).toEqual([
				50, 70,
			]);
		}
	});

	it.each(["t", "a"])(
		"leaves the child %s where it is, starting no move",
		(id) => {
			const state = selecting([id]);
			const start = { x: 50, y: edgesOf(loaded, id).top + 5 };
			const { dragged, released } = dragThrough(
				state,
				objectTarget(id),
				start,
				{ x: 120, y: 200 },
			);
			expect(dragged.drag?.kind).toBe("inert");
			expect(released.objects).toBe(state.objects);
		},
	);

	it("leaves a selection holding a child among others where it is", () => {
		const state = selecting(["b", "outside"]);
		const { released } = dragThrough(
			state,
			objectTarget("outside"),
			{ x: 420, y: 20 },
			{ x: 500, y: 100 },
		);
		expect(released.objects).toBe(state.objects);
	});

	it("lays the stack out on the release of a figure's resize, not before", () => {
		const aEdges = edgesOf(loaded, "a");
		const { dragged, released } = dragThrough(
			selecting(["a"]),
			RESIZE_BOTTOM,
			{ x: 150, y: aEdges.bottom },
			{ x: 150, y: aEdges.bottom + 60 },
		);
		expect(edgesOf(dragged, "a").bottom).toBe(aEdges.bottom + 60);
		expect(edgesOf(dragged, "b")).toEqual(edgesOf(loaded, "b"));
		expectStacked(released);
		expect(edgesOf(released, "b").top).toBe(edgesOf(loaded, "b").top + 60);
	});

	it("lays the stack out on every frame of the flow's own resize", () => {
		const fEdges = edgesOf(loaded, "f");
		const { dragged, released } = dragThrough(
			selecting(["f"]),
			RESIZE_RIGHT,
			{ x: fEdges.right, y: (fEdges.top + fEdges.bottom) / 2 },
			{ x: fEdges.right - 150, y: (fEdges.top + fEdges.bottom) / 2 },
		);
		for (const state of [dragged, released]) {
			expect(edgesOf(state, "f").right).toBe(150);
			for (const id of ["t", "a", "g", "b"]) {
				expect(edgesOf(state, id).right).toBe(150 - PADDING);
			}
			expectStacked(state);
		}
	});

	it("neither turns nor flips a selection holding a flow", () => {
		const fEdges = edgesOf(loaded, "f");
		const middleY = (fEdges.top + fEdges.bottom) / 2;
		const outsideRight = edgesOf(loaded, "outside").right;
		const selected = dispatch(loaded, {
			type: "SET_SELECTION",
			ids: ["f", "outside"],
		});
		expect(
			readAllowedSelectionTransforms(selected.objects, ["f", "outside"])
				.turnAndFlip,
		).toBe(false);
		const turned = dragThrough(
			selected,
			{
				targetKind: "control",
				targetId: "transform",
				targetAction: "rotation",
			},
			{ x: outsideRight / 2, y: fEdges.top - 100 },
			{ x: outsideRight + 200, y: middleY },
		).released;
		const throughZero = dragThrough(
			selected,
			RESIZE_RIGHT,
			{ x: outsideRight, y: middleY },
			{ x: -outsideRight, y: middleY },
		).released;
		expect(turned.objects.outside).toMatchObject({ rotation: 0 });
		expect(edgesOf(turned, "f")).toEqual(fEdges);
		expect(throughZero.objects.outside).toMatchObject({ scaleX: 1 });
		for (const state of [turned, throughZero]) {
			expect(flowOf(state)).not.toHaveProperty("rotation");
			expect(flowOf(state)).not.toHaveProperty("scaleX");
			expect(flowOf(state)).not.toHaveProperty("scaleY");
		}
	});

	it("scales a flow's width in a selection resized, laying its height out again", () => {
		const fEdges = edgesOf(loaded, "f");
		const middleY = (fEdges.top + fEdges.bottom) / 2;
		const outsideRight = edgesOf(loaded, "outside").right;
		const selected = dispatch(loaded, {
			type: "SET_SELECTION",
			ids: ["f", "outside"],
		});
		const { released } = dragThrough(
			selected,
			RESIZE_RIGHT,
			{ x: outsideRight, y: middleY },
			{ x: outsideRight / 2, y: middleY },
		);
		// A multi-selection keeps its proportions (createMultiSelectGroup), so the
		// flow's top moves too.
		const flowEdges = edgesOf(released, "f");
		expect(flowEdges).toMatchObject({ left: 0, right: 150 });
		expect(edgesOf(released, "t")).toMatchObject({
			top: flowEdges.top + PADDING,
			right: 150 - PADDING,
		});
		expect(flowEdges.bottom).toBe(edgesOf(released, "b").bottom + PADDING);
	});
});

describe("canvasReducer: commands over a flow's children", () => {
	const canRun = (state: CanvasControllerState, commandId: string) =>
		registries.command.get(commandId)?.canExecute?.(state, registries) ?? true;

	it("moves no child with the arrow keys, and what a figure holds with each", () => {
		for (const command of ["move-left", "move-up"]) {
			expect(canRun(selecting(["a"]), command)).toBe(false);
			expect(canRun(selecting(["t"]), command)).toBe(false);
			expect(canRun(selecting(["g1"]), command)).toBe(true);
		}
		expect(canRun(selecting(["b", "outside"]), "move-right")).toBe(false);
	});

	it("withholds the stacking order, grouping and the layout commands", () => {
		expect(canRun(selecting(["a"]), "bringForward")).toBe(false);
		expect(canRun(selecting(["a", "b"]), "group")).toBe(false);
		expect(canRun(selecting(["b", "outside"]), "group")).toBe(false);
		expect(canRun(selecting(["f", "outside"]), "group")).toBe(false);
		expect(canRun(selecting(["a", "g"]), "layoutTopToBottom")).toBe(false);
		expect(canRun(selecting(["a", "outside"]), "layoutTopToBottom")).toBe(
			false,
		);
		// Shapes of two figures, or a figure's shape with one outside, are not grouped.
		expect(canRun(selecting(["a1", "g1"]), "group")).toBe(false);
		expect(canRun(selecting(["g1", "outside"]), "group")).toBe(false);
		// Inside a figure the shapes stay in it.
		expect(canRun(selecting(["g1", "g2"]), "group")).toBe(true);
	});

	it("does not switch a text child's layout", () => {
		expect(canRun(selecting(["t"]), "toggleTextLayout")).toBe(false);
	});

	it("closes the stack up when a child is deleted, and undo brings it back", () => {
		const deleted = run(selecting(["a"]), "delete");
		expect(deleted.objects.a).toBeUndefined();
		expect(deleted.objects.a1).toBeUndefined();
		expect(edgesOf(deleted, "g").top).toBe(edgesOf(loaded, "a").top);
		const undone = run(deleted, "undo");
		expect(undone.objects).toEqual(loaded.objects);
	});

	it("puts a duplicated child right after it in the flow and lays the flow out", () => {
		const duplicated = run(selecting(["a"]), "duplicate");
		const childIds = flowOf(duplicated).childIds;
		expect(childIds).toHaveLength(5);
		expect(childIds.slice(0, 2)).toEqual(["t", "a"]);
		const copyId = childIds[2];
		expect(duplicated.objects[copyId].type).toBe("figure");
		expect(edgesOf(duplicated, copyId).top).toBe(
			edgesOf(duplicated, "a").bottom + GAP,
		);
		expect(edgesOf(duplicated, "b").top).toBe(
			edgesOf(loaded, "b").top + 40 + GAP,
		);
	});

	it("duplicates a flow with what it holds, laid out", () => {
		const duplicated = run(selecting(["f"]), "duplicate");
		const copyId = duplicated.rootIds.find(
			(id) => !loaded.rootIds.includes(id),
		);
		const copy = duplicated.objects[copyId ?? ""] as unknown as FlowState;
		expect(copy.childIds).toHaveLength(4);
		expect(copy.height).toBe(flowOf(loaded).height);
	});
});

describe("canvasReducer: the sidebar's fields on a flow's children", () => {
	const update = (
		state: CanvasControllerState,
		property: "x" | "y" | "height",
		value: number,
	) =>
		dispatch(state, {
			type: "TRANSFORM_PROPERTY_UPDATE",
			property,
			value,
			commit: true,
		});

	it("takes no x or y from a child, nor a height from the flow", () => {
		for (const id of ["t", "a"]) {
			const state = selecting([id]);
			expect(update(state, "x", 60)).toBe(state);
			expect(update(state, "y", 500)).toBe(state);
		}
		const flow = selecting(["f"]);
		expect(update(flow, "height", 900)).toBe(flow);
	});
});

describe("canvasReducer: the sidebar's fields on a flow", () => {
	const update = (
		state: CanvasControllerState,
		property: "x" | "y" | "width",
		value: number,
	) =>
		dispatch(state, {
			type: "TRANSFORM_PROPERTY_UPDATE",
			property,
			value,
			commit: true,
		});

	it("moves the flow to a stated x and y, carrying what it holds", () => {
		const moved = update(update(selecting(["f"]), "x", 50), "y", 70);
		for (const id of ["f", "t", "a", "a1", "g", "g1", "g2", "b"]) {
			const before = edgesOf(loaded, id);
			const after = edgesOf(moved, id);
			expect([after.left - before.left, after.top - before.top]).toEqual([
				50, 70,
			]);
		}
	});

	it("takes a stated width and lays the stack out at it", () => {
		const resized = update(selecting(["f"]), "width", 150);
		expect(edgesOf(resized, "f")).toMatchObject({ left: 0, right: 150 });
		expect(edgesOf(resized, "t").right).toBe(150 - PADDING);
		expectStacked(resized);
	});

	it("offers the two handles that change its width", () => {
		expect(registries.objectTransformHandles.resolve(flowOf(loaded))).toEqual({
			resize: "width",
		});
	});
});

describe("canvasReducer: typing in a flow", () => {
	it("lays the flow out around the draft as the commit lays it out", () => {
		const editing = createTestState(flowDoc, {
			selection: selectionOf(["t"], textSlotPartSelection("body")),
			mode: { kind: "textEdit", draft: { text: "Heading" } },
		});
		const longText =
			"A heading that runs on long enough to wrap onto several lines in the flow.";
		const typed = dispatch(editing, {
			type: "UPDATE_TEXT_EDIT",
			text: longText,
		});
		const draftObjects = graftTextEditDraft(
			typed,
			registries.objectContentResizer,
			createFlowDraftPlacement(registries),
		);
		expect(draftObjects.b).not.toEqual(loaded.objects.b);

		const committed = dispatch(typed, { type: "END_TEXT_EDIT", commit: true });
		for (const id of ["t", "a", "a1", "g", "g1", "g2", "b", "f"]) {
			expect(edgesOf({ ...committed, objects: draftObjects }, id)).toEqual(
				edgesOf(committed, id),
			);
		}
	});
});
