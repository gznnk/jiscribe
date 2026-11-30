import { describe, expect, it } from "vitest";

import { createDocValidatorRegistry } from "../../../registries/ObjectDocValidatorRegistry";
import { dropEmptiedGroup } from "../stripObjectNode";

const registry = createDocValidatorRegistry();

describe("dropEmptiedGroup", () => {
	it("drops a group the walk emptied, reporting its id for the connector cascade", () => {
		const result = dropEmptiedGroup(
			{ id: "g1", type: "group", children: [] },
			"root[0]",
			registry,
		);
		expect(result.node).toBeUndefined();
		expect(result.removedIds).toEqual(["g1"]);
		expect(result.warnings).toEqual([
			{
				path: "root[0]",
				message:
					"All children had unknown object types and no id: the group was dropped with them.",
				severity: "warning",
				id: "g1",
			},
		]);
	});

	it("drops an emptied group without an id, which has nothing to cascade", () => {
		const result = dropEmptiedGroup(
			{ type: "group", children: [] },
			"root[0]",
			registry,
		);
		expect(result.node).toBeUndefined();
		expect(result.removedIds).toEqual([]);
		expect(result.warnings[0].id).toBeUndefined();
	});

	it("passes through every node that is not an emptied group", () => {
		const node = { id: "g1", type: "group", children: [{ id: "r1" }] };
		const result = dropEmptiedGroup(node, "root[0]", registry);
		expect(result.node).toBe(node);
		expect(result.warnings).toEqual([]);
	});

	it("keeps an emptied flow, which may stand empty", () => {
		const node = { id: "f1", type: "flow", children: [] };
		const result = dropEmptiedGroup(node, "root[0]", registry);
		expect(result.node).toBe(node);
		expect(result.removedIds).toEqual([]);
	});

	it("tells a group by the registry's features, not by the type name", () => {
		const node = { id: "g1", type: "group", children: [] };
		const result = dropEmptiedGroup(
			node,
			"root[0]",
			createDocValidatorRegistry({ presetDefinitions: {} }),
		);
		expect(result.node).toBe(node);
	});
});
