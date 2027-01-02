import { describe, expect, it } from "vitest";

import { OVER_ARGUMENT_LIMIT } from "../../../ops/__tests__/support/overArgumentLimit";
import { collectRemovedIds } from "../collectRemovedIds";

describe("collectRemovedIds", () => {
	it("collects the node's own id and every descendant's, in document order", () => {
		expect(
			collectRemovedIds({
				id: "a",
				children: [
					{ id: "b", children: [{ id: "c" }] },
					{ id: "d" },
					"not-an-object",
					{ type: "rect" },
				],
			}),
		).toEqual(["a", "b", "c", "d"]);
	});

	it("descends into children of an unknown type, whose structure is not ours to trust", () => {
		expect(
			collectRemovedIds({ id: "a", type: "hexagram", children: [{ id: "b" }] }),
		).toEqual(["a", "b"]);
	});

	it.each([
		["a node without an id", { children: [{ id: "b" }] }, ["b"]],
		["a node whose children is not an array", { id: "a", children: {} }, ["a"]],
		["a non-object", "nope", []],
	])("handles %s", (_label, node, expected) => {
		expect(collectRemovedIds(node)).toEqual(expected);
	});
});

describe("collectRemovedIds over many nodes", () => {
	it("collects more ids below one child than a call can take as arguments", () => {
		const children: { id: string }[] = [];
		for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
			children.push({ id: `n${index}` });
		}

		const ids = collectRemovedIds({
			id: "outer",
			children: [{ id: "inner", children }],
		});

		expect(ids).toHaveLength(OVER_ARGUMENT_LIMIT + 2);
		expect(ids.slice(0, 3)).toEqual(["outer", "inner", "n0"]);
	});
});
