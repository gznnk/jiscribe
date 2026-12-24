import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { sortObjectIdsByZOrder } from "../sortObjectIdsByZOrder";

/**
 * Test tree:
 *   rootIds: [group1, rect4]
 *   group1 (group)
 *     group2 (group)
 *       rect1
 *       rect2
 *     group3 (group)
 *       rect3
 *   rect4
 */
const objects: Record<string, ObjectState> = {
	group1: {
		id: "group1",
		type: "group",
		parentId: undefined,
		childIds: ["group2", "group3"],
	} as unknown as GroupState,
	group2: {
		id: "group2",
		type: "group",
		parentId: "group1",
		childIds: ["rect1", "rect2"],
	} as unknown as GroupState,
	rect1: { id: "rect1", parentId: "group2" } as ObjectState,
	rect2: { id: "rect2", parentId: "group2" } as ObjectState,
	group3: {
		id: "group3",
		type: "group",
		parentId: "group1",
		childIds: ["rect3"],
	} as unknown as GroupState,
	rect3: { id: "rect3", parentId: "group3" } as ObjectState,
	rect4: { id: "rect4", parentId: undefined } as ObjectState,
};
const rootIds = ["group1", "rect4"];

describe("sortObjectIdsByZOrder", () => {
	it("sorts siblings with the same parent by childIds order", () => {
		expect(sortObjectIdsByZOrder(["rect2", "rect1"], objects, rootIds)).toEqual(
			["rect1", "rect2"],
		);
	});

	it("sorts elements under different groups sharing a common ancestor in the correct order", () => {
		expect(sortObjectIdsByZOrder(["rect3", "rect1"], objects, rootIds)).toEqual(
			["rect1", "rect3"],
		);
	});

	it("sorts elements belonging to different root elements by rootIds order", () => {
		expect(sortObjectIdsByZOrder(["rect4", "rect2"], objects, rootIds)).toEqual(
			["rect2", "rect4"],
		);
	});

	it("sorts a mixed list including groups in hierarchical order", () => {
		expect(
			sortObjectIdsByZOrder(
				["rect4", "group1", "rect3", "group2", "rect1"],
				objects,
				rootIds,
			),
		).toEqual(["group1", "group2", "rect1", "rect3", "rect4"]);
	});

	it("does not change the order when already sorted", () => {
		const sorted = [
			"group1",
			"group2",
			"rect1",
			"rect2",
			"group3",
			"rect3",
			"rect4",
		];
		expect(sortObjectIdsByZOrder(sorted, objects, rootIds)).toEqual(sorted);
	});

	it("returns an empty array when passed an empty array", () => {
		expect(sortObjectIdsByZOrder([], objects, rootIds)).toEqual([]);
	});

	it("returns a single-element array as-is", () => {
		expect(sortObjectIdsByZOrder(["rect1"], objects, rootIds)).toEqual([
			"rect1",
		]);
	});

	it("does not mutate the original array", () => {
		const input = ["rect4", "rect2", "rect1"];
		const copy = [...input];
		sortObjectIdsByZOrder(input, objects, rootIds);
		expect(input).toEqual(copy);
	});

	describe("few ids among many roots", () => {
		// 40 roots: rect4 and group1 sit among 38 fillers, far apart and in the
		// opposite order to the tree above.
		const fillerIds = Array.from(
			{ length: 38 },
			(_, index) => `filler${index}`,
		);
		const manyObjects: Record<string, ObjectState> = { ...objects };
		for (const id of fillerIds) {
			manyObjects[id] = { id, parentId: undefined } as ObjectState;
		}
		const manyRootIds = [
			...fillerIds.slice(0, 5),
			"rect4",
			...fillerIds.slice(5, 30),
			"group1",
			...fillerIds.slice(30),
		];

		it("orders them by where their roots sit", () => {
			expect(
				sortObjectIdsByZOrder(
					["rect3", "filler37", "rect4", "filler0", "rect1"],
					manyObjects,
					manyRootIds,
				),
			).toEqual(["filler0", "rect4", "rect1", "rect3", "filler37"]);
		});

		it("gives the same order as sorting every root and keeping those ids", () => {
			const ids = ["filler20", "rect2", "filler3", "rect4", "group3"];
			const allIds = Object.keys(manyObjects);

			expect(sortObjectIdsByZOrder(ids, manyObjects, manyRootIds)).toEqual(
				sortObjectIdsByZOrder(allIds, manyObjects, manyRootIds).filter((id) =>
					ids.includes(id),
				),
			);
		});

		it("puts an id whose root is not listed behind the others", () => {
			expect(
				sortObjectIdsByZOrder(
					["filler9", "rect1"],
					manyObjects,
					manyRootIds.filter((id) => id !== "group1"),
				),
			).toEqual(["rect1", "filler9"]);
		});
	});
});
