import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc } from "./support/fixtures";
import { canvasToDoc } from "../../../states/canvas/CanvasMapper";
import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ClipboardData } from "../../commands/selection/ClipboardData";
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
 * Flow `f` holding, top to bottom, the text `t`, the rect `a` (40 square, at the
 * inner left), the figure `g` of `g1` and `g2`, and the rect `b` (40 square,
 * shifted to x 100). Every y is 0, for the layout to decide.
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
				rectDoc("a", INNER_LEFT, 0, 40),
				{
					id: "g",
					type: "group",
					children: [rectDoc("g1", 40, 0, 20), rectDoc("g2", 80, 10, 20)],
				},
				rectDoc("b", 100, 0, 40),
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

const RESIZE_BOTTOM_RIGHT = {
	targetKind: "control",
	targetId: "transform",
	targetAction: "resize:bottomRight",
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
	const tops = ["t", "a", "g", "b"].map((id) =>
		id === "g" ? edgesOf(state, "g1").top : edgesOf(state, id).top,
	);
	expect(tops[0]).toBe(CONTENT_TOP);
	expect(tops[1]).toBe(edgesOf(state, "t").bottom + GAP);
	expect(tops[2]).toBe(edgesOf(state, "a").bottom + GAP);
	expect(tops[3]).toBe(edgesOf(state, "g2").bottom + GAP);
	expect(edgesOf(state, "f").bottom).toBe(edgesOf(state, "b").bottom + PADDING);
};

describe("canvasReducer: flow on load", () => {
	it("stacks the children from the top, keeping each one's x", () => {
		expectStacked(loaded);
		expect(edgesOf(loaded, "t")).toMatchObject({
			left: INNER_LEFT,
			right: INNER_RIGHT,
		});
		expect(edgesOf(loaded, "b").left).toBe(100);
		expect(edgesOf(loaded, "g2").left - edgesOf(loaded, "g1").left).toBe(40);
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
		for (const id of ["f", "t", "a", "g1", "g2", "b"]) {
			const before = edgesOf(loaded, id);
			const after = edgesOf(released, id);
			expect([after.left - before.left, after.top - before.top]).toEqual([
				50, 70,
			]);
		}
	});

	it("moves a lone child across only, held inside the padding", () => {
		const { dragged, released } = dragThrough(
			selecting(["b"]),
			objectTarget("b"),
			{ x: 120, y: 0 },
			{ x: -200, y: 300 },
		);
		// Held there while the drag lasts, not only once the flow lays it out.
		for (const state of [dragged, released]) {
			expect(edgesOf(state, "b")).toEqual({
				...edgesOf(loaded, "b"),
				left: INNER_LEFT,
				right: INNER_LEFT + 40,
			});
		}
		expect(edgesOf(released, "b")).toEqual({
			...edgesOf(loaded, "b"),
			left: INNER_LEFT,
			right: INNER_LEFT + 40,
		});
	});

	it("offers a dragged child no snap up or down", () => {
		const state = selecting(["a"]);
		const aEdges = edgesOf(loaded, "a");
		const start = { x: aEdges.left + 10, y: aEdges.top + 10 };
		// The top would come 2 short of the flow's top and the outside rect's.
		const last = { x: start.x, y: start.y - aEdges.top + 2 };
		const withSnap = (type: "dragStart" | "drag", to: typeof last) => {
			const action = drag(type, objectTarget("a"), start, to) as unknown as {
				gesture: { mods: { ctrl: boolean } };
			};
			action.gesture.mods.ctrl = false;
			return action as unknown as CanvasAction;
		};
		const dragged = dispatch(
			state,
			withSnap("dragStart", start),
			withSnap("drag", last),
		);
		const { drag: openDrag } = dragged;
		expect(openDrag?.kind).toBe("move");
		expect(openDrag?.snapFeedback?.y ?? []).toEqual([]);
	});

	it("leaves a text child where it is", () => {
		const state = selecting(["t"]);
		const { released } = dragThrough(
			state,
			objectTarget("t"),
			{ x: 50, y: 30 },
			{ x: 120, y: 200 },
		);
		expect(released.objects).toBe(state.objects);
	});

	it("leaves a selection holding a child among others where it is", () => {
		const state = selecting(["a", "outside"]);
		const { released } = dragThrough(
			state,
			objectTarget("outside"),
			{ x: 420, y: 20 },
			{ x: 500, y: 100 },
		);
		expect(released.objects).toBe(state.objects);
	});

	it("lets a shape in a figure move freely and lays the flow out on release", () => {
		const { dragged, released } = dragThrough(
			selecting(["g2"]),
			objectTarget("g2"),
			{ x: 90, y: 0 },
			{ x: 90, y: 100 },
		);
		// Mid-drag the shape goes where the drag takes it, and nothing below moves.
		expect(edgesOf(dragged, "b")).toEqual(edgesOf(loaded, "b"));
		expectStacked(released);
		expect(edgesOf(released, "b").top).toBeGreaterThan(
			edgesOf(loaded, "b").top,
		);
	});

	it("lays the stack out on the release of a child's resize, not before", () => {
		const aEdges = edgesOf(loaded, "a");
		const { dragged, released } = dragThrough(
			selecting(["a"]),
			RESIZE_BOTTOM_RIGHT,
			{ x: aEdges.right, y: aEdges.bottom },
			{ x: aEdges.right, y: aEdges.bottom + 60 },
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
			expect(edgesOf(state, "t").right).toBe(150 - PADDING);
			// b, shifted to x 100 and 40 wide, no longer fits and comes inside.
			expect(edgesOf(state, "b").right).toBe(150 - PADDING);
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

	it("moves a lone child with the left and right keys only", () => {
		expect(canRun(selecting(["a"]), "move-left")).toBe(true);
		expect(canRun(selecting(["a"]), "move-up")).toBe(false);
		expect(canRun(selecting(["t"]), "move-left")).toBe(false);
		expect(canRun(selecting(["a", "outside"]), "move-right")).toBe(false);
		expect(canRun(selecting(["g1"]), "move-up")).toBe(true);
	});

	it("withholds the stacking order, grouping and the layout commands", () => {
		expect(canRun(selecting(["a"]), "bringForward")).toBe(false);
		expect(canRun(selecting(["a", "b"]), "group")).toBe(false);
		expect(canRun(selecting(["a", "outside"]), "group")).toBe(false);
		expect(canRun(selecting(["f", "outside"]), "group")).toBe(false);
		expect(canRun(selecting(["g"]), "ungroup")).toBe(false);
		expect(canRun(selecting(["a", "b"]), "layoutTopToBottom")).toBe(false);
		expect(canRun(selecting(["a", "outside"]), "layoutTopToBottom")).toBe(
			false,
		);
		// Inside a figure the shapes stay in it.
		expect(canRun(selecting(["g1", "g2"]), "group")).toBe(true);
	});

	it("does not switch a text child's layout", () => {
		expect(canRun(selecting(["t"]), "toggleTextLayout")).toBe(false);
	});

	it("closes the stack up when a child is deleted, and undo brings it back", () => {
		const deleted = run(selecting(["a"]), "delete");
		expect(deleted.objects.a).toBeUndefined();
		expect(edgesOf(deleted, "g1").top).toBe(edgesOf(loaded, "a").top);
		const undone = run(deleted, "undo");
		expect(undone.objects).toEqual(loaded.objects);
	});

	it("puts a duplicated child right after it in the flow and lays the flow out", () => {
		const duplicated = run(selecting(["a"]), "duplicate");
		const childIds = flowOf(duplicated).childIds;
		expect(childIds).toHaveLength(5);
		expect(childIds.slice(0, 2)).toEqual(["t", "a"]);
		const copyId = childIds[2];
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

describe("canvasReducer: pasting and duplicating into a flow", () => {
	/** flowDoc, plus `outside2` beside `outside` and the connector `c` between them. */
	const pasteDoc = {
		version: 1,
		root: [
			...flowDoc.root,
			rectDoc("outside2", 500, 0, 40),
			{
				id: "c",
				type: "connector",
				points: [],
				source: { owner: { id: "outside" }, anchor: { kind: "center" } },
				target: { anchor: { kind: "center" }, owner: { id: "outside2" } },
			},
		],
	} as unknown as CanvasDoc;
	const selectingInPasteDoc = (ids: string[]) =>
		createTestState(pasteDoc, { selection: selectionOf(ids) });

	/**
	 * Pastes with `selectedIds` selected: a copy of the ids `copied` names, made
	 * by the copy command, or `copied` itself when it is a payload. `before` is the
	 * state the paste ran on.
	 */
	const pasteCopyOf = (
		copied: string[] | ClipboardData,
		selectedIds: string[],
	) => {
		const data = Array.isArray(copied)
			? run(selectingInPasteDoc(copied), "copy").internalClipboard
			: copied;
		expect(data).not.toBeNull();
		const before = selectingInPasteDoc(selectedIds);
		const pasted = dispatch(before, { type: "PASTE", data: data! });
		return { before, pasted };
	};

	/** The ids `state` holds that `before` did not, in the order `ids` lists them. */
	const addedIn = (
		ids: readonly string[],
		before: CanvasControllerState,
	): string[] => ids.filter((id) => before.objects[id] === undefined);

	/** Where the selection frame of a multi-selection lies. */
	const selectionFrameEdgesOf = (state: CanvasControllerState): Edges => {
		expect(state.multiSelectGroup).not.toBeNull();
		return edgesOf(
			{
				...state,
				objects: { frame: state.multiSelectGroup as never },
			},
			"frame",
		);
	};

	it("stacks a paste right after the selected child, keeping the copy's x", () => {
		const { before, pasted } = pasteCopyOf(["b"], ["a"]);
		const childIds = flowOf(pasted).childIds;
		const [copyId] = addedIn(childIds, before);
		expect(childIds).toEqual(["t", "a", copyId, "g", "b"]);
		expect(pasted.rootIds).toEqual(before.rootIds);
		expect(pasted.selection.objectIds).toEqual([copyId]);
		expect(pasted.objects[copyId].parentId).toBe("f");
		expect(edgesOf(pasted, copyId)).toMatchObject({
			left: edgesOf(loaded, "b").left,
			top: edgesOf(pasted, "a").bottom + GAP,
		});
		expect(edgesOf(pasted, "g1").top).toBe(
			edgesOf(pasted, copyId).bottom + GAP,
		);
		expect(pasted.lastDuplicate).toBeNull();
	});

	it("stacks after the last selected child, in the clipboard's order, under one frame", () => {
		const { before, pasted } = pasteCopyOf(["a", "b"], ["t", "a"]);
		const childIds = flowOf(pasted).childIds;
		const [copyA, copyB] = addedIn(childIds, before);
		expect(childIds).toEqual(["t", "a", copyA, copyB, "g", "b"]);
		expect(edgesOf(pasted, copyA).left).toBe(INNER_LEFT);
		expect(edgesOf(pasted, copyB).left).toBe(edgesOf(loaded, "b").left);
		expect(edgesOf(pasted, copyB).top).toBe(
			edgesOf(pasted, copyA).bottom + GAP,
		);
		expect(selectionFrameEdgesOf(pasted)).toEqual({
			left: INNER_LEFT,
			right: edgesOf(pasted, copyB).right,
			top: edgesOf(pasted, copyA).top,
			bottom: edgesOf(pasted, copyB).bottom,
		});
	});

	it("stacks the shapes and puts the connector between them at the root", () => {
		const { before, pasted } = pasteCopyOf(["outside", "outside2"], ["b"]);
		const childIds = flowOf(pasted).childIds;
		const stackedIds = addedIn(childIds, before);
		expect(stackedIds).toHaveLength(2);
		expect(childIds).toEqual(["t", "a", "g", "b", ...stackedIds]);
		const [connectorCopyId] = addedIn(pasted.rootIds, before);
		expect(pasted.rootIds).toEqual([...before.rootIds, connectorCopyId]);
		expect(pasted.objects[connectorCopyId]).toMatchObject({
			type: "connector",
			source: { owner: { id: stackedIds[0] } },
			target: { owner: { id: stackedIds[1] } },
		});
	});

	it.each([
		["nothing is selected", []],
		["the flow itself is selected", ["f"]],
		["a shape in a figure is selected", ["g1"]],
		["a child is selected with an object outside the flow", ["a", "outside"]],
	])("pastes at the root, shifted, when %s", (_label, selectedIds) => {
		const { before, pasted } = pasteCopyOf(["b"], selectedIds);
		const [copyId] = addedIn(pasted.rootIds, before);
		expect(pasted.objects[copyId].parentId).toBeUndefined();
		expect(edgesOf(pasted, copyId).left).toBe(edgesOf(loaded, "b").left + 20);
		expect(flowOf(pasted).childIds).toEqual(flowOf(before).childIds);
	});

	it("pastes at the root when the clipboard holds what a flow cannot stack", () => {
		const { before, pasted } = pasteCopyOf(["f"], ["a"]);
		expect(addedIn(pasted.rootIds, before)).toHaveLength(1);
		expect(flowOf(pasted).childIds).toEqual(flowOf(before).childIds);
	});

	it("pastes a payload of connectors alone at the root, shifted", () => {
		const freeConnector = {
			__type: "jiscribe-canvas-clipboard",
			version: 1,
			objects: {
				free: {
					id: "free",
					type: "connector",
					points: [{ x: 50, y: 50 }],
					source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
					target: { anchor: { kind: "free", point: { x: 100, y: 100 } } },
				},
			},
			rootIds: ["free"],
			center: { x: 50, y: 50 },
		} as unknown as ClipboardData;
		const { before, pasted } = pasteCopyOf(freeConnector, ["a"]);
		const [copyId] = addedIn(pasted.rootIds, before);
		expect(pasted.objects[copyId]).toMatchObject({
			source: { anchor: { point: { x: 20, y: 20 } } },
		});
		expect(flowOf(pasted).childIds).toEqual(flowOf(before).childIds);
	});

	it("takes a paste into a flow back with one undo", () => {
		const { before, pasted } = pasteCopyOf(["a", "b"], ["a"]);
		const undone = run(pasted, "undo");
		expect(undone.objects).toEqual(before.objects);
		expect(undone.rootIds).toEqual(before.rootIds);
	});

	it("duplicates children without shifting them across, under one frame", () => {
		const before = selecting(["a", "b"]);
		const duplicated = run(before, "duplicate");
		const childIds = flowOf(duplicated).childIds;
		const [copyA, copyB] = addedIn(childIds, before);
		expect(childIds).toEqual(["t", "a", "g", "b", copyA, copyB]);
		expect(edgesOf(duplicated, copyA).left).toBe(INNER_LEFT);
		expect(edgesOf(duplicated, copyB).left).toBe(edgesOf(loaded, "b").left);
		expect(duplicated.lastDuplicate).toBeNull();
		expect(selectionFrameEdgesOf(duplicated)).toEqual({
			left: INNER_LEFT,
			right: edgesOf(duplicated, copyB).right,
			top: edgesOf(duplicated, copyA).top,
			bottom: edgesOf(duplicated, copyB).bottom,
		});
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

	it("takes a lone child's x and leaves its y to the flow", () => {
		const state = selecting(["b"]);
		expect(update(state, "y", 500)).toBe(state);
		expect(edgesOf(update(state, "x", 60), "b").left).toBe(60);
	});

	it("takes neither from a text child, nor a height from the flow", () => {
		const text = selecting(["t"]);
		expect(update(text, "x", 60)).toBe(text);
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
		for (const id of ["f", "t", "a", "g1", "g2", "b"]) {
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
		for (const id of ["t", "a", "g1", "g2", "b", "f"]) {
			expect(edgesOf({ ...committed, objects: draftObjects }, id)).toEqual(
				edgesOf(committed, id),
			);
		}
	});
});
