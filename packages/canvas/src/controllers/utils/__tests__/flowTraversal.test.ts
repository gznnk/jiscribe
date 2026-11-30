import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import type { TextState } from "../../../states/objects/primitives/text/TextState";
import { withChildIds } from "../../../states/utils/containerState";
import type { CanvasControllerState } from "../../CanvasTypes";
import {
	hasLayoutScope,
	resolveLayoutScope,
} from "../../commands/arrange/layout/resolveLayoutScope";
import { selectContextMenuTarget } from "../../gestures/handlers/canvas/utils/selectContextMenuTarget";
import { ObjectEventHandler } from "../../gestures/handlers/objects/ObjectEventHandler";
import type { CanvasEvent } from "../../gestures/registry/GestureHandlerTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import { createCanvasReducer } from "../../reducer/canvasReducer";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { cleanupGroups } from "../cleanupGroups";
import { copyObjectsRecord, createCowObjects } from "../cowObjects";
import { graftTextEditDraft } from "../graftTextEditDraft";
import { reconcileFlowLayouts } from "../reconcileFlowLayouts";
import { restoreHistorySnapshot } from "../restoreHistorySnapshot";
import { updateGroupBoundsFromRoot } from "../updateGroupBoundsFromRoot";

/**
 * How the canvas's tree walks treat a flow: where they go into it, where they stop at
 * it, and what they keep of what a flow restacks.
 */

const registries = createTestRegistries();
const { objectContentResizer } = registries;

const rect = (id: string, x = 0, y = 0) => ({
	id,
	type: "rect",
	x,
	y,
	width: 100,
	height: 40,
});

const flowDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				x: 80,
				y: 40,
				width: 400,
				padding: 20,
				gap: 10,
				children: [
					{ id: "text-1", type: "text", x: 0, y: 0, text: "First" },
					rect("rect-1"),
					{
						id: "group-1",
						type: "group",
						children: [rect("rect-2"), rect("rect-3", 120, 0)],
					},
					rect("rect-4"),
				],
			},
			rect("rect-outside", 700, 0),
			rect("rect-outside-2", 900, 300),
		],
	}) as unknown as CanvasDoc;

const withSelection = (ids: string[]): CanvasControllerState =>
	createTestState(flowDoc(), { selection: selectionOf(ids) });

type Frame = { cx: number; cy: number; width: number; height: number };
const frameOf = (state: CanvasControllerState, id: string): Frame =>
	state.objects[id] as unknown as Frame;
const topOf = (state: CanvasControllerState, id: string): number =>
	frameOf(state, id).cy - frameOf(state, id).height / 2;

describe("automatic layout around a flow", () => {
	it("leaves a flow's children out of what it arranges", () => {
		expect(
			hasLayoutScope(withSelection(["rect-1", "rect-4"]), registries),
		).toBe(false);
		const graphs = resolveLayoutScope(
			withSelection(["rect-1", "rect-outside", "rect-outside-2"]),
			registries,
		);
		expect(
			graphs.flatMap(({ nodes }) => nodes.map(({ id }) => id)).sort(),
		).toEqual(["rect-outside", "rect-outside-2"]);
	});

	it("arranges a flow as one node", () => {
		const graphs = resolveLayoutScope(
			withSelection(["flow-1", "rect-outside"]),
			registries,
		);
		expect(
			graphs.flatMap(({ nodes }) => nodes.map(({ id }) => id)).sort(),
		).toEqual(["flow-1", "rect-outside"]);
	});
});

describe("dragging what a flow stacks", () => {
	const dragState = (selectedId: string): CanvasControllerState => {
		const state = withSelection([selectedId]);
		return {
			...state,
			drag: {
				kind: "move",
				snapFeedback: null,
				axisLockFeedback: null,
				edgeScrollEnabled: false,
				startSnapshot: {
					objects: state.objects,
					keyPoints: {},
					snapCandidates: { x: [], y: [] },
					selection: state.selection,
					selectedIdsWithDescendants: new Set([selectedId]),
					multiSelectGroup: null,
					viewport: state.viewport,
				},
			},
		} as unknown as CanvasControllerState;
	};
	const drag = (selectedId: string): CanvasEvent =>
		({
			type: "drag",
			targetKind: "object",
			targetId: selectedId,
			button: 0,
			delta: { x: 50, y: 30 },
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		}) as unknown as CanvasEvent;

	it("moves nothing for a flow's child, and a root object as before", () => {
		const stacked = dragState("rect-1");
		const atRoot = dragState("rect-outside");

		const stackedAfter = ObjectEventHandler.handle(
			stacked,
			drag("rect-1"),
			registries,
		);
		const atRootAfter = ObjectEventHandler.handle(
			atRoot,
			drag("rect-outside"),
			registries,
		);

		expect(stackedAfter.objects["rect-1"]).toBe(stacked.objects["rect-1"]);
		expect(frameOf(atRootAfter, "rect-outside").cx).toBe(
			frameOf(atRoot, "rect-outside").cx + 50,
		);
	});
});

describe("the context menu over a flow's child", () => {
	it("picks the child even while its flow is selected", () => {
		const state = withSelection(["flow-1"]);

		const after = selectContextMenuTarget(
			state,
			{
				type: "contextMenu",
				targetKind: "object",
				targetId: "rect-1",
				mods: { shift: false, alt: false, ctrl: false, meta: false },
			} as unknown as CanvasEvent,
			registries,
		);

		expect(after.selection.objectIds).toEqual(["rect-1"]);
	});
});

describe("group cleanup and frames inside a flow", () => {
	it("puts the one child left in a group in the group's place in the flow", () => {
		const state = withSelection([]);
		const group = state.objects["group-1"] as GroupState;
		const { "rect-3": _gone, ...objects } = state.objects;

		const after = cleanupGroups({
			...state,
			objects: { ...objects, "group-1": withChildIds(group, ["rect-2"]) },
		});

		expect((after.objects["flow-1"] as FlowState).childIds).toEqual([
			"text-1",
			"rect-1",
			"rect-2",
			"rect-4",
		]);
		expect(after.objects["rect-2"].parentId).toBe("flow-1");
	});

	it("keeps a group in a flow whose one child is a turned group", () => {
		const state = withSelection([]);
		const group = state.objects["group-1"] as GroupState;
		const turned = {
			...group,
			id: "group-turned",
			parentId: "group-1",
			rotation: 30,
			childIds: ["rect-2", "rect-3"],
		} as GroupState;
		const after = cleanupGroups({
			...state,
			objects: {
				...state.objects,
				"group-1": withChildIds(group, ["group-turned"]),
				"group-turned": turned,
				"rect-2": { ...state.objects["rect-2"], parentId: "group-turned" },
				"rect-3": { ...state.objects["rect-3"], parentId: "group-turned" },
			},
		});

		expect((after.objects["flow-1"] as FlowState).childIds).toContain(
			"group-1",
		);
		expect((after.objects["group-1"] as GroupState).childIds).toEqual([
			"group-turned",
		]);
	});

	it("settles the frame of a group a flow stacks, the climb stopping at the flow", () => {
		const state = withSelection([]);
		const rect3 = frameOf(state, "rect-3");
		const moved: CanvasControllerState = {
			...state,
			objects: {
				...state.objects,
				"rect-3": {
					...state.objects["rect-3"],
					cx: rect3.cx + 100,
				} as ObjectState,
			},
		};

		const after = updateGroupBoundsFromRoot(moved, "group-1");

		expect(frameOf(after, "group-1").width).toBeCloseTo(
			frameOf(state, "group-1").width + 100,
			9,
		);
	});
});

/** A state whose paragraph is measured short, and the flow stacked around that. */
const withShortParagraph = (): CanvasControllerState => {
	const state = withSelection([]);
	const paragraph = frameOf(state, "text-1");
	const stale: CanvasControllerState = {
		...state,
		objects: {
			...state.objects,
			"text-1": {
				...state.objects["text-1"],
				cy: paragraph.cy - paragraph.height / 2 + 0.5,
				height: 1,
			} as ObjectState,
		},
	};
	return reconcileFlowLayouts(stale, state, objectContentResizer);
};

describe("restoring history measured under an older face", () => {
	it("restacks a flow around the boxes the restore measures again", () => {
		const settled = withSelection([]);
		const stale = withShortParagraph();
		const entry = {
			...stale.history.present,
			source: { ...stale.history.present.source, objects: stale.objects },
			// Recorded before the face this generation measures with.
			textMeasurementGeneration: -1,
		};

		const restored = restoreHistorySnapshot(
			stale,
			{ past: [], present: entry, future: [] },
			registries,
		);

		expect(topOf(restored, "rect-1")).toBeCloseTo(topOf(settled, "rect-1"), 9);
	});
});

describe("reconcileFlowLayouts over a flattened map against a view", () => {
	it("restacks what a drag's close-out wrote, as it does over two plain maps", () => {
		const state = withSelection([]);
		const paragraph = state.objects["text-1"] as TextState;
		const resizer = objectContentResizer.get("text");
		const retyped = {
			...paragraph,
			text: {
				body: {
					...paragraph.text?.body,
					text: "First, now long enough to wrap onto a second line and then a third one",
				},
			},
		};
		const previousView = createCowObjects(state.objects);
		const closed = copyObjectsRecord(previousView);
		closed["text-1"] = resizer ? resizer(retyped, {}) : retyped;

		const overView = reconcileFlowLayouts(
			{ ...state, objects: closed },
			{ ...state, objects: previousView },
			objectContentResizer,
		);
		const overPlain = reconcileFlowLayouts(
			{ ...state, objects: closed },
			state,
			objectContentResizer,
		);

		expect(topOf(overView, "rect-1")).toBeGreaterThan(topOf(state, "rect-1"));
		expect(overView.objects).toEqual(overPlain.objects);
		const untouched = { ...state, objects: copyObjectsRecord(previousView) };
		expect(
			reconcileFlowLayouts(
				untouched,
				{ ...state, objects: previousView },
				objectContentResizer,
			),
		).toBe(untouched);
	});
});

describe("the text edit draft in a flow", () => {
	it("hands back the previous keystroke's objects for what the keystroke did not move", () => {
		const canvasReducer = createCanvasReducer(registries);
		const editing = canvasReducer(withSelection(["rect-1"]), {
			type: "SET_SELECTION",
			ids: ["text-1"],
		});
		const draftAt = (text: string) => ({
			...editing,
			selection: {
				objectIds: ["text-1"],
				part: {
					kind: "textSlot",
					ranges: [{ anchorId: "body", focusId: "body" }],
				},
			},
			mode: { kind: "textEdit" as const, draft: { text } },
		});

		const first = graftTextEditDraft(
			draftAt("First, long enough to wrap onto a second line of the column"),
			objectContentResizer,
		);
		// One more character on the same lines: nothing below the paragraph moves.
		const second = graftTextEditDraft(
			draftAt("First, long enough to wrap onto a second line of the column!"),
			objectContentResizer,
			first,
		);

		expect(first["rect-1"]).not.toBe(editing.objects["rect-1"]);
		for (const id of ["rect-1", "group-1", "rect-2", "rect-3", "rect-4"]) {
			expect(second[id]).toBe(first[id]);
		}
		expect(second["text-1"]).not.toBe(first["text-1"]);
	});
});
