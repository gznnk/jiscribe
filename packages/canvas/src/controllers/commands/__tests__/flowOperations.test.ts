import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";
import { RectFeatures } from "@jiscribe/doc/model/objects/primitives/rect/RectDoc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createTestState } from "../../reducer/__tests__/support/createTestState";
import { createCanvasReducer } from "../../reducer/canvasReducer";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { isClipboardData } from "../selection/ClipboardData";
import type { ClipboardData } from "../selection/ClipboardData";

const registries = createTestRegistries();
const canvasReducer = createCanvasReducer(registries);

const rect = (id: string, x = 0, y = 0) => ({
	id,
	type: "rect",
	x,
	y,
	width: 100,
	height: 40,
});

/** A column of a rect, a group of two rects, and another rect; a rect at the root beside it. */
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
		],
	}) as unknown as CanvasDoc;

const withSelection = (ids: string[]): CanvasControllerState =>
	createTestState(flowDoc(), { selection: selectionOf(ids) });

const run = (state: CanvasControllerState, commandId: string) =>
	canvasReducer(state, { type: "COMMAND", commandId });

const childIdsOf = (state: CanvasControllerState): string[] =>
	(state.objects["flow-1"] as FlowState).childIds;

const topOf = (object: ObjectState): number => {
	const frame = object as unknown as { cy: number; height: number };
	return frame.cy - frame.height / 2;
};

describe("deleting inside a flow", () => {
	it("raises what follows a deleted child", () => {
		const state = withSelection(["rect-1"]);

		const after = run(state, "delete");

		expect(childIdsOf(after)).toEqual(["group-1", "rect-4"]);
		expect(topOf(after.objects["group-1"])).toBeCloseTo(40 + 20, 9);
	});

	it("drops a group emptied by the deletion from the flow's children", () => {
		const state = withSelection(["rect-2", "rect-3"]);

		const after = run(state, "delete");

		expect(after.objects["group-1"]).toBeUndefined();
		expect(childIdsOf(after)).toEqual(["rect-1", "rect-4"]);
	});

	it("keeps a flow left with nothing in it", () => {
		const state = withSelection(["rect-1", "group-1", "rect-4"]);

		const after = run(state, "delete");

		expect(childIdsOf(after)).toEqual([]);
		expect(after.rootIds).toContain("flow-1");
	});

	it("takes a flow's children with it", () => {
		const after = run(withSelection(["flow-1"]), "delete");

		for (const id of ["flow-1", "rect-1", "group-1", "rect-2", "rect-4"]) {
			expect(after.objects[id]).toBeUndefined();
		}
	});
});

/** What CopyCommand puts on the clipboard for the selection. */
const copy = (state: CanvasControllerState): ClipboardData =>
	run(state, "copy").internalClipboard as ClipboardData;

/** The payload as a foreign clipboard may carry it: every object without its `features`. */
const withoutFeatures = (
	data: Omit<ClipboardData, "objects"> & {
		objects: Record<string, Record<string, unknown>>;
	},
): unknown => ({
	...data,
	objects: Object.fromEntries(
		Object.entries(data.objects).map(([id, object]) => {
			const { features: _features, ...rest } = object;
			return [id, rest];
		}),
	),
});

describe("the clipboard and flows", () => {
	const isValid = (data: unknown) =>
		isClipboardData(
			JSON.parse(JSON.stringify(data)),
			registries.objectStateValidator,
			(type) => registries.objectMapper.getFeatures(type)?.children,
		);

	it("accepts a flow copied with its children", () => {
		const data = copy(withSelection(["flow-1"]));

		expect(Object.keys(data.objects)).toEqual(
			expect.arrayContaining(["flow-1", "rect-1", "group-1", "rect-2"]),
		);
		expect(isValid(data)).toBe(true);
	});

	it("refuses a flow held by a group", () => {
		const data = copy(withSelection(["flow-1"]));
		const tampered = {
			...data,
			objects: {
				...data.objects,
				"group-1": {
					...data.objects["group-1"],
					childIds: ["rect-2", "rect-3", "flow-1"],
				},
			},
		};

		expect(isValid(tampered)).toBe(false);
	});

	it("refuses a flow stacking a flow, and a flow stacking a turned group", () => {
		const data = copy(withSelection(["flow-1"]));
		const nestedFlow = {
			...data.objects["flow-1"],
			id: "flow-2",
			childIds: [],
		};
		const stackingFlow = {
			...data,
			objects: {
				...data.objects,
				"flow-2": nestedFlow,
				"flow-1": {
					...data.objects["flow-1"],
					childIds: [
						...(data.objects["flow-1"] as FlowState).childIds,
						"flow-2",
					],
				},
			},
		};
		const turnedGroup = {
			...data,
			objects: {
				...data.objects,
				"group-1": { ...data.objects["group-1"], rotation: 30 },
			},
		};

		expect(isValid(stackingFlow)).toBe(false);
		expect(isValid(turnedGroup)).toBe(false);
	});

	it("refuses a flow held by a group, and a flow stacking a turned group, when the payload carries no features", () => {
		const data = copy(withSelection(["flow-1"]));
		const heldFlow = withoutFeatures({
			...data,
			objects: {
				...data.objects,
				"rect-5": { ...data.objects["rect-4"], id: "rect-5" },
				"flow-2": {
					...data.objects["flow-1"],
					id: "flow-2",
					childIds: ["rect-5"],
				},
				"group-1": {
					...data.objects["group-1"],
					childIds: ["rect-2", "rect-3", "flow-2"],
				},
			},
		});
		const turnedGroup = withoutFeatures({
			...data,
			objects: {
				...data.objects,
				"group-1": { ...data.objects["group-1"], rotation: 30 },
			},
		});

		expect(isValid(heldFlow)).toBe(false);
		expect(isValid(turnedGroup)).toBe(false);
	});

	it("refuses a flow held by a group, and a flow stacking a turned group, whatever features the payload claims", () => {
		const data = copy(withSelection(["flow-1"]));
		const heldFlow = {
			...data,
			objects: {
				...data.objects,
				"rect-5": { ...data.objects["rect-4"], id: "rect-5" },
				"flow-2": {
					...data.objects["flow-1"],
					id: "flow-2",
					childIds: ["rect-5"],
					features: GroupFeatures,
				},
				"group-1": {
					...data.objects["group-1"],
					childIds: ["rect-2", "rect-3", "flow-2"],
				},
			},
		};
		const turnedGroup = {
			...data,
			objects: {
				...data.objects,
				"group-1": {
					...data.objects["group-1"],
					rotation: 30,
					features: RectFeatures,
				},
			},
		};

		expect(isValid(heldFlow)).toBe(false);
		expect(isValid(turnedGroup)).toBe(false);
	});

	it("refuses a flow whose children are not on the clipboard, and a cycle through one", () => {
		const data = copy(withSelection(["flow-1"]));
		const dangling = {
			...data,
			objects: {
				...data.objects,
				"flow-1": { ...data.objects["flow-1"], childIds: ["missing"] },
			},
		};
		const cyclic = {
			...data,
			objects: {
				...data.objects,
				"flow-1": { ...data.objects["flow-1"], childIds: ["flow-1"] },
			},
		};

		expect(isValid(dangling)).toBe(false);
		expect(isValid(cyclic)).toBe(false);
	});

	it("pastes right after the last selected child when the selection is one flow's children", () => {
		const data = copy(withSelection(["rect-outside"]));
		const state = withSelection(["rect-1", "group-1"]);

		const after = canvasReducer(state, { type: "PASTE", data });

		const [pastedId] = after.selection.objectIds;
		expect(childIdsOf(after)).toEqual([
			"rect-1",
			"group-1",
			pastedId,
			"rect-4",
		]);
		expect(after.objects[pastedId].parentId).toBe("flow-1");
		expect(after.rootIds).not.toContain(pastedId);
	});

	it("pastes a flow at the root even over a selection of one flow's children", () => {
		const data = copy(withSelection(["flow-1"]));
		const state = withSelection(["rect-1"]);

		const after = canvasReducer(state, { type: "PASTE", data });

		const [pastedId] = after.selection.objectIds;
		expect(childIdsOf(after)).toEqual(["rect-1", "group-1", "rect-4"]);
		expect(after.rootIds.at(-1)).toBe(pastedId);
	});

	it("pastes at the root over a selection reaching outside the flow", () => {
		const data = copy(withSelection(["rect-outside"]));
		const state = withSelection(["rect-1", "rect-outside"]);

		const after = canvasReducer(state, { type: "PASTE", data });

		const [pastedId] = after.selection.objectIds;
		expect(after.rootIds.at(-1)).toBe(pastedId);
		expect(childIdsOf(after)).toEqual(["rect-1", "group-1", "rect-4"]);
	});

	it("duplicates a child right after it in its flow", () => {
		const after = run(withSelection(["rect-1"]), "duplicate");

		const [duplicateId] = after.selection.objectIds;
		expect(childIdsOf(after)).toEqual([
			"rect-1",
			duplicateId,
			"group-1",
			"rect-4",
		]);
	});
});

describe("what a flow withholds from the existing commands", () => {
	const canExecute = (ids: string[], commandId: string) =>
		registries.command
			.get(commandId)
			?.canExecute?.(withSelection(ids), registries);

	it("withholds the nudges, the z-order commands and the text layout switch from a flow's child", () => {
		for (const commandId of [
			"move-up",
			"move-right-large",
			"bringForward",
			"sendToBack",
		]) {
			expect(canExecute(["rect-1"], commandId)).toBe(false);
			// A shape inside a group the flow stacks keeps them.
			expect(canExecute(["rect-2"], commandId)).toBe(true);
		}
	});

	it("groups one flow's children with each other alone, and never a flow", () => {
		expect(canExecute(["rect-1", "rect-4"], "group")).toBe(true);
		expect(canExecute(["rect-1", "rect-outside"], "group")).toBe(false);
		expect(canExecute(["flow-1", "rect-outside"], "group")).toBe(false);
	});

	it("puts a group of a flow's children where the first of them was", () => {
		const after = run(withSelection(["rect-1", "rect-4"]), "group");

		const [groupId] = after.selection.objectIds;
		expect(childIdsOf(after)).toEqual([groupId, "group-1"]);
		expect(after.objects[groupId].parentId).toBe("flow-1");
	});

	it("dissolves a group a flow stacks into the flow, where it stood", () => {
		const after = run(withSelection(["group-1"]), "ungroup");

		expect(childIdsOf(after)).toEqual(["rect-1", "rect-2", "rect-3", "rect-4"]);
		expect(after.objects["rect-2"].parentId).toBe("flow-1");
	});
});

/** The column with its group holding a turned group beside a rect, which a document allows. */
const nestedTurnedDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				x: 80,
				y: 40,
				width: 400,
				children: [
					rect("rect-1"),
					{
						id: "group-1",
						type: "group",
						children: [
							{
								id: "group-turned",
								type: "group",
								rotation: 30,
								children: [rect("rect-2"), rect("rect-3", 120, 0)],
							},
							rect("rect-4", 0, 80),
						],
					},
				],
			},
			{
				id: "group-root",
				type: "group",
				children: [
					{
						id: "group-root-turned",
						type: "group",
						rotation: 30,
						children: [rect("rect-5", 600, 0), rect("rect-6", 720, 0)],
					},
					rect("rect-7", 600, 100),
				],
			},
		],
	}) as unknown as CanvasDoc;

describe("turned groups and a flow", () => {
	const nestedWithSelection = (ids: string[]) =>
		createTestState(nestedTurnedDoc(), { selection: selectionOf(ids) });

	it("withholds ungrouping a stacked group that would stand a turned group in the flow", () => {
		const ungroup = registries.command.get("ungroup");

		expect(
			ungroup?.canExecute?.(nestedWithSelection(["group-1"]), registries),
		).toBe(false);
		// At the root the turned group may stand on its own.
		expect(
			ungroup?.canExecute?.(nestedWithSelection(["group-root"]), registries),
		).toBe(true);
	});

	it("keeps the group a deletion leaves holding only the turned group", () => {
		const after = run(nestedWithSelection(["rect-4"]), "delete");

		expect(childIdsOf(after)).toEqual(["rect-1", "group-1"]);
		expect(after.objects["group-turned"].parentId).toBe("group-1");
	});

	it("pastes an upright group holding a turned one into the flow, looking at the top level only", () => {
		const data = copy(nestedWithSelection(["group-root"]));

		const after = canvasReducer(nestedWithSelection(["rect-1"]), {
			type: "PASTE",
			data,
		});

		const [pastedId] = after.selection.objectIds;
		expect(childIdsOf(after)).toEqual(["rect-1", pastedId, "group-1"]);
	});
});
