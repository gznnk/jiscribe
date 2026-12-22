import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { OVER_ARGUMENT_LIMIT } from "../../../__tests__/support/overArgumentLimit";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import { SendToBackCommand } from "../SendToBackCommand";

const registries = createTestRegistries();

const makeState = (params: {
	selection: CanvasSelection;
	objects: Record<string, ObjectState>;
	rootIds: string[];
}): CanvasControllerState =>
	({ ...params, commitVersion: 0 }) as unknown as CanvasControllerState;

const makeRect = (id: string, parentId?: string): ObjectState =>
	({ id, type: "rect", parentId }) as ObjectState;

const makeGroup = (id: string, childIds: string[]): GroupState =>
	({ id, type: "group", parentId: undefined, childIds }) as GroupState;

describe("SendToBackCommand", () => {
	describe("selection at the root level", () => {
		it("moves a single selection to the start of rootIds (the back)", () => {
			const state = makeState({
				selection: selectionOf(["c"]),
				objects: { a: makeRect("a"), b: makeRect("b"), c: makeRect("c") },
				rootIds: ["a", "b", "c"],
			});
			const nextState = SendToBackCommand.execute(state, registries);
			expect(nextState.rootIds).toEqual(["c", "a", "b"]);
		});

		it("moves a multi-selection to the start preserving original z order, not selection order", () => {
			const state = makeState({
				// selected in order: frontmost d → backmost b
				selection: selectionOf(["d", "b"]),
				objects: {
					a: makeRect("a"),
					b: makeRect("b"),
					c: makeRect("c"),
					d: makeRect("d"),
				},
				rootIds: ["a", "b", "c", "d"],
			});
			const nextState = SendToBackCommand.execute(state, registries);
			// keeps the relative order within rootIds [b, d], not the selection order [d, b]
			expect(nextState.rootIds).toEqual(["b", "d", "a", "c"]);
		});

		it("does not change the order among unselected objects", () => {
			const state = makeState({
				selection: selectionOf(["c"]),
				objects: {
					a: makeRect("a"),
					b: makeRect("b"),
					c: makeRect("c"),
					d: makeRect("d"),
				},
				rootIds: ["a", "b", "c", "d"],
			});
			const nextState = SendToBackCommand.execute(state, registries);
			expect(nextState.rootIds).toEqual(["c", "a", "b", "d"]);
		});

		it("increments commitVersion", () => {
			const state = makeState({
				selection: selectionOf(["b"]),
				objects: { a: makeRect("a"), b: makeRect("b") },
				rootIds: ["a", "b"],
			});
			const nextState = SendToBackCommand.execute(state, registries);
			expect(nextState.commitVersion).toBe(state.commitVersion + 1);
		});
	});

	describe("selection within the same group", () => {
		it("moves a multi-selection to the start of childIds preserving original z order", () => {
			const state = makeState({
				// selected in order: frontmost child3 → backmost child1
				selection: selectionOf(["child3", "child1"]),
				objects: {
					group1: makeGroup("group1", ["child1", "child2", "child3"]),
					child1: makeRect("child1", "group1"),
					child2: makeRect("child2", "group1"),
					child3: makeRect("child3", "group1"),
				},
				rootIds: ["group1"],
			});
			const nextState = SendToBackCommand.execute(state, registries);
			const updatedGroup = nextState.objects["group1"] as GroupState;
			// keeps the relative order within childIds [child1, child3], not the selection order [child3, child1]
			expect(updatedGroup.childIds).toEqual(["child1", "child3", "child2"]);
			// rootIds is not changed
			expect(nextState.rootIds).toEqual(["group1"]);
		});
	});
});

describe("SendToBackCommand on a selection of more objects than a call can take as arguments", () => {
	const selectedIds: string[] = [];
	for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
		selectedIds.push(`r${index}`);
	}
	// The unselected sibling starts at the end the selection goes to.
	const siblingIds = ["still", ...selectedIds];
	const movedIds = [...selectedIds, "still"];
	const makeRects = (parentId?: string): Record<string, ObjectState> => {
		const rects: Record<string, ObjectState> = {};
		for (const id of siblingIds) {
			rects[id] = makeRect(id, parentId);
		}
		return rects;
	};

	it("moves them at the root", () => {
		const nextState = SendToBackCommand.execute(
			makeState({
				selection: selectionOf(selectedIds),
				objects: makeRects(),
				rootIds: siblingIds,
			}),
			registries,
		);

		expect(nextState.rootIds).toEqual(movedIds);
	}, 20_000);

	it("moves them within their group", () => {
		const nextState = SendToBackCommand.execute(
			makeState({
				selection: selectionOf(selectedIds),
				objects: { ...makeRects("g"), g: makeGroup("g", siblingIds) },
				rootIds: ["g"],
			}),
			registries,
		);

		expect((nextState.objects.g as GroupState).childIds).toEqual(movedIds);
	}, 20_000);
});
