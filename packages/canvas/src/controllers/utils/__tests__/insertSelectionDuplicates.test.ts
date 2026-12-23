import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import { OVER_ARGUMENT_LIMIT } from "../../__tests__/support/overArgumentLimit";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { insertSelectionDuplicates } from "../insertSelectionDuplicates";

describe("insertSelectionDuplicates", () => {
	it("puts more copies into the group than a call can take as arguments, right after the last selected child", () => {
		const selectedIds: string[] = [];
		const objects: Record<string, ObjectState> = {};
		for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
			const id = `r${index}`;
			selectedIds.push(id);
			objects[id] = { id, type: "rect", parentId: "g" } as ObjectState;
		}
		objects.above = {
			id: "above",
			type: "rect",
			parentId: "g",
		} as ObjectState;
		objects.g = {
			id: "g",
			type: "group",
			childIds: [...selectedIds, "above"],
		} as GroupState;

		const inserted = insertSelectionDuplicates(
			selectedIds,
			objects,
			["g"],
			{ x: 0, y: 0 },
			createTestRegistries().objectBehavior,
		);

		expect(inserted.newObjectIds).toHaveLength(OVER_ARGUMENT_LIMIT);
		const { childIds } = inserted.objects.g as GroupState;
		expect(childIds).toHaveLength(OVER_ARGUMENT_LIMIT * 2 + 1);
		expect(
			childIds.slice(OVER_ARGUMENT_LIMIT - 1, OVER_ARGUMENT_LIMIT + 1),
		).toEqual([selectedIds[OVER_ARGUMENT_LIMIT - 1], inserted.newObjectIds[0]]);
		expect(childIds.slice(-2)).toEqual([
			inserted.newObjectIds[OVER_ARGUMENT_LIMIT - 1],
			"above",
		]);
	}, 20_000);
});
