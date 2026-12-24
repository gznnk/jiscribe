import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import type {
	CanvasControllerState,
	DragStartSnapshot,
} from "../../../CanvasTypes";
import { createTestState } from "../../../reducer/__tests__/support/createTestState";
import { rectDoc } from "../../../reducer/__tests__/support/fixtures";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { vertexPartSelection } from "../../../selection/__tests__/support/vertexPartSelection";
import { createCowObjects } from "../../../utils/cowObjects";
import { createInertDrag } from "../../../utils/uiState/createInertDrag";
import { groupStructureSettleStep } from "../../steps/groupStructureSettleStep";
import { dropEmptyOrSingleGroups } from "../dropEmptyOrSingleGroups";

const registries = createTestRegistries();

const groupDoc = (
	id: string,
	children: unknown[],
	fields: Record<string, unknown> = {},
): unknown => ({ id, type: "group", children, ...fields });

const docOf = (root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

const groupOf = (state: CanvasControllerState, id: string): GroupState =>
	state.objects[id] as GroupState;

/**
 * `state` with the objects in `removedIds` gone from the map and from the
 * `childIds` (or `rootIds`) holding them, as a command deleting them leaves it
 * before the settling.
 */
const withoutObjects = (
	state: CanvasControllerState,
	removedIds: readonly string[],
): CanvasControllerState => {
	const removedSet = new Set(removedIds);
	const objects: Record<string, ObjectState> = {};
	for (const [id, object] of Object.entries(state.objects)) {
		if (removedSet.has(id)) {
			continue;
		}
		const group = object as GroupState;
		objects[id] =
			object.type === "group" &&
			group.childIds.some((childId) => removedSet.has(childId))
				? ({
						...group,
						childIds: group.childIds.filter(
							(childId) => !removedSet.has(childId),
						),
					} as GroupState)
				: object;
	}
	return {
		...state,
		objects,
		rootIds: state.rootIds.filter((id) => !removedSet.has(id)),
	};
};

const settle = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
): CanvasControllerState =>
	dropEmptyOrSingleGroups(state, previousState, registries);

describe("dropEmptyOrSingleGroups", () => {
	it("removes a group left with no member from the root", () => {
		const loaded = createTestState(
			docOf([
				rectDoc("r0", 0, 0),
				groupDoc("g1", [rectDoc("r1", 50, 0), rectDoc("r2", 100, 0)]),
			]),
		);

		const settled = settle(withoutObjects(loaded, ["r1", "r2"]), loaded);

		expect(settled.objects.g1).toBeUndefined();
		expect(settled.rootIds).toEqual(["r0"]);
	});

	it("dissolves a group left with one member, which takes its place in the root", () => {
		const loaded = createTestState(
			docOf([
				rectDoc("r0", 0, 0),
				groupDoc("g1", [rectDoc("r1", 50, 0), rectDoc("r2", 100, 0)]),
				rectDoc("r3", 200, 0),
			]),
		);

		const settled = settle(withoutObjects(loaded, ["r2"]), loaded);

		expect(settled.objects.g1).toBeUndefined();
		expect(settled.rootIds).toEqual(["r0", "r1", "r3"]);
		expect(settled.objects.r1.parentId).toBeUndefined();
	});

	it("puts the one member at the group's place in its parent's childIds", () => {
		const loaded = createTestState(
			docOf([
				groupDoc("outer", [
					rectDoc("r0", 0, 0),
					groupDoc("inner", [rectDoc("r1", 50, 0), rectDoc("r2", 100, 0)]),
					rectDoc("r3", 200, 0),
				]),
			]),
		);

		const settled = settle(withoutObjects(loaded, ["r2"]), loaded);

		expect(settled.objects.inner).toBeUndefined();
		expect(groupOf(settled, "outer").childIds).toEqual(["r0", "r1", "r3"]);
		expect(settled.objects.r1.parentId).toBe("outer");
		expect(settled.rootIds).toEqual(["outer"]);
	});

	it("dissolves the parent too when removing an empty group leaves it with one member", () => {
		const loaded = createTestState(
			docOf([
				groupDoc("outer", [
					groupDoc("inner", [rectDoc("r1", 50, 0), rectDoc("r2", 100, 0)]),
					rectDoc("r3", 200, 0),
				]),
			]),
		);

		const settled = settle(withoutObjects(loaded, ["r1", "r2"]), loaded);

		expect(settled.objects.inner).toBeUndefined();
		expect(settled.objects.outer).toBeUndefined();
		expect(settled.rootIds).toEqual(["r3"]);
		expect(settled.objects.r3.parentId).toBeUndefined();
	});

	it("dissolves a rotated group, leaving its member where it is drawn", () => {
		const loaded = createTestState(
			docOf([
				groupDoc("g1", [rectDoc("r1", 50, 0), rectDoc("r2", 100, 0)], {
					rotation: 30,
				}),
			]),
		);
		expect(groupOf(loaded, "g1").rotation).toBe(30);

		const settled = settle(withoutObjects(loaded, ["r2"]), loaded);

		expect(settled.objects.g1).toBeUndefined();
		expect(settled.rootIds).toEqual(["r1"]);
		expect(settled.objects.r1).toEqual({
			...loaded.objects.r1,
			parentId: undefined,
		});
	});

	it("moves a selected dissolved group onto its member, drops a removed one, and rebuilds the multi-select frame", () => {
		const loaded = createTestState(
			docOf([
				groupDoc("g1", [rectDoc("r1", 0, 0), rectDoc("r2", 50, 0)]),
				groupDoc("g2", [rectDoc("r3", 100, 0), rectDoc("r4", 150, 0)]),
				rectDoc("r5", 300, 0),
			]),
		);
		const selected: CanvasControllerState = {
			...loaded,
			selection: selectionOf(["g1", "g2", "r5"]),
		};

		const settled = settle(
			withoutObjects(selected, ["r2", "r3", "r4"]),
			selected,
		);

		expect(settled.selection).toEqual(selectionOf(["r1", "r5"]));
		expect(settled.multiSelectGroup).not.toBeNull();
		expect(settled.multiSelectGroup?.width).toBeGreaterThan(
			// r1 and r5 span from x = 0 to x = 310.
			300,
		);
	});

	it("keeps the first place of an id the selection names twice once followed", () => {
		const loaded = createTestState(
			docOf([groupDoc("g1", [rectDoc("r1", 0, 0), rectDoc("r2", 50, 0)])]),
		);
		const selected: CanvasControllerState = {
			...loaded,
			selection: selectionOf(["r1", "g1"]),
		};

		const settled = settle(withoutObjects(selected, ["r2"]), selected);

		expect(settled.selection.objectIds).toEqual(["r1"]);
		expect(settled.multiSelectGroup).toBeNull();
	});

	it("drops the part pick when the sole selected object is dissolved", () => {
		const loaded = createTestState(
			docOf([groupDoc("g1", [rectDoc("r1", 0, 0), rectDoc("r2", 50, 0)])]),
		);
		const selected: CanvasControllerState = {
			...loaded,
			selection: selectionOf(["g1"], vertexPartSelection(0)),
		};

		const settled = settle(withoutObjects(selected, ["r2"]), selected);

		expect(settled.selection).toEqual(selectionOf(["r1"]));
	});

	it("leaves the selection as it was when it names none of the groups", () => {
		const loaded = createTestState(
			docOf([
				groupDoc("g1", [rectDoc("r1", 0, 0), rectDoc("r2", 50, 0)]),
				rectDoc("r3", 100, 0),
			]),
		);
		const selected: CanvasControllerState = {
			...loaded,
			selection: selectionOf(["r3"]),
		};

		const settled = settle(withoutObjects(selected, ["r2"]), selected);

		expect(settled.objects.g1).toBeUndefined();
		expect(settled.selection).toBe(selected.selection);
		expect(settled.multiSelectGroup).toBe(selected.multiSelectGroup);
	});

	it("returns the state itself when no group's members changed", () => {
		const loaded = createTestState(
			docOf([groupDoc("g1", [rectDoc("r1", 0, 0)]), rectDoc("r2", 50, 0)]),
		);
		const moved: CanvasControllerState = {
			...loaded,
			objects: {
				...loaded.objects,
				r2: { ...loaded.objects.r2, cx: 80 } as ObjectState,
				// Moved with its member: a new object, the same childIds.
				g1: { ...loaded.objects.g1, cx: 10 } as ObjectState,
			},
		};

		expect(settle(moved, loaded)).toBe(moved);
		expect(settle(loaded, loaded)).toBe(loaded);
	});

	it("leaves a group loaded with one member, and every group it does not touch, as the same objects", () => {
		const loaded = createTestState(
			docOf([
				groupDoc("single", [rectDoc("r0", 0, 0)]),
				groupDoc("g1", [rectDoc("r1", 50, 0), rectDoc("r2", 100, 0)]),
				groupDoc("g2", [rectDoc("r3", 200, 0), rectDoc("r4", 250, 0)]),
			]),
		);

		const settled = settle(withoutObjects(loaded, ["r2"]), loaded);

		expect(settled.objects.g1).toBeUndefined();
		expect(settled.objects.single).toBe(loaded.objects.single);
		expect(settled.objects.g2).toBe(loaded.objects.g2);
		expect(settled.objects.r3).toBe(loaded.objects.r3);
	});

	it("dissolves a group a transition added with one member", () => {
		const loaded = createTestState(docOf([rectDoc("r1", 0, 0)]));
		const added: CanvasControllerState = {
			...loaded,
			objects: {
				...loaded.objects,
				r1: { ...loaded.objects.r1, parentId: "g-new" },
				"g-new": {
					...createTestState(
						docOf([
							groupDoc("g-new", [rectDoc("x", 0, 0), rectDoc("y", 9, 9)]),
						]),
					).objects["g-new"],
					childIds: ["r1"],
				} as GroupState,
			},
			rootIds: ["g-new"],
		};

		const settled = settle(added, loaded);

		expect(settled.objects["g-new"]).toBeUndefined();
		expect(settled.rootIds).toEqual(["r1"]);
	});

	it("reads only the written ids of a copy-on-write view, past a group loaded with one member", () => {
		const loaded = createTestState(
			docOf([
				groupDoc("single", [rectDoc("r0", 0, 0)]),
				groupDoc("g1", [rectDoc("r1", 50, 0), rectDoc("r2", 100, 0)]),
			]),
		);
		const objects = createCowObjects(loaded.objects);
		objects.g1 = { ...groupOf(loaded, "g1"), childIds: ["r1"] } as GroupState;

		const settled = settle({ ...loaded, objects }, loaded);

		expect(settled.objects.g1).toBeUndefined();
		expect(settled.objects.single).toBe(loaded.objects.single);
		expect(settled.rootIds).toEqual(["single", "r1"]);
	});

	it("is idempotent: settling its own result again returns it", () => {
		const loaded = createTestState(
			docOf([groupDoc("g1", [rectDoc("r1", 0, 0), rectDoc("r2", 50, 0)])]),
		);
		const settled = settle(withoutObjects(loaded, ["r2"]), loaded);

		expect(settle(settled, settled)).toBe(settled);
		expect(settle(settled, loaded)).toBe(settled);
	});
});

describe("groupStructureSettleStep", () => {
	const loaded = createTestState(
		docOf([groupDoc("g1", [rectDoc("r1", 0, 0), rectDoc("r2", 50, 0)])]),
	);
	const context = {
		previousState: loaded,
		transitionResult: loaded,
		registries,
		forceRemeasure: false,
	};

	it("is the structure kind", () => {
		expect(groupStructureSettleStep.kind).toBe("structure");
	});

	it("dissolves on an edit", () => {
		const edited = withoutObjects(loaded, ["r2"]);

		expect(
			groupStructureSettleStep.settle(edited, context).objects.g1,
		).toBeUndefined();
	});

	it("does nothing on a transition that adopted a history entry", () => {
		const adopted: CanvasControllerState = {
			...withoutObjects(loaded, ["r2"]),
			history: { ...loaded.history, present: { ...loaded.history.present } },
		};

		expect(groupStructureSettleStep.settle(adopted, context)).toBe(adopted);
	});

	it("does nothing on a transition back to the objects a drag opened on", () => {
		const beforeDrag = createTestState(
			docOf([groupDoc("g1", [rectDoc("r1", 0, 0)])]),
		);
		// The frame before: the drag open, the group holding a second member.
		const previousState: CanvasControllerState = {
			...beforeDrag,
			objects: {
				...beforeDrag.objects,
				g1: { ...beforeDrag.objects.g1, childIds: ["r1", "r2"] } as GroupState,
			},
			drag: createInertDrag({} as DragStartSnapshot, beforeDrag.objects),
		};

		expect(
			groupStructureSettleStep.settle(beforeDrag, {
				...context,
				previousState,
				transitionResult: beforeDrag,
			}),
		).toBe(beforeDrag);
	});
});
