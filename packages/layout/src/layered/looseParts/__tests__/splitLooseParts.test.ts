import { describe, expect, it } from "vitest";

import type { LayeredGraph } from "../../types";
import { splitLooseParts } from "../splitLooseParts";

const graphOf = (
	nodeIds: string,
	links: string,
	parentIds: Readonly<Record<string, string>> = {},
): LayeredGraph => ({
	nodes: nodeIds
		.split(" ")
		.map((id) => ({ id, width: 100, height: 40, parentId: parentIds[id] })),
	containers: [...new Set(Object.values(parentIds))].map((id) => ({ id })),
	edges:
		links === ""
			? []
			: links.split(" ").map((id) => ({
					id,
					sourceId: id[0],
					targetId: id[2],
				})),
});

const idsOf = ({ nodes, containers, edges }: LayeredGraph): string =>
	[...nodes, ...containers, ...edges].map(({ id }) => id).join(" ");

describe("splitLooseParts", () => {
	it("tells what no edge joins from the flow, on the side of the flow's first node it was given on", () => {
		const split = splitLooseParts(graphOf("x a y b c d z", "c>d a>b"));

		expect(idsOf(split!.flow)).toBe("a b c d c>d a>b");
		expect(split!.before.map(idsOf)).toEqual(["x"]);
		expect(split!.after.map(idsOf)).toEqual(["y", "z"]);
	});

	it("takes a node with a self loop alone for loose, and keeps the loop with it", () => {
		const split = splitLooseParts(graphOf("x a b", "x>x a>b"));

		expect(idsOf(split!.flow)).toBe("a b a>b");
		expect(split!.before.map(idsOf)).toEqual(["x x>x"]);
	});

	it("keeps a loose container whole, and a lone node in the flow's container with the flow", () => {
		const split = splitLooseParts(
			graphOf("a x b y z", "a>b", { b: "in", y: "in", x: "out", z: "out" }),
		);

		expect(idsOf(split!.flow)).toBe("a b y in a>b");
		expect(split!.before).toEqual([]);
		expect(split!.after.map(idsOf)).toEqual(["x z out"]);
	});

	it.each([
		["every part is loose", "x y", "x>x"],
		["none is", "a b", "a>b"],
	])("answers nothing when %s", (_, nodeIds, links) => {
		expect(splitLooseParts(graphOf(nodeIds, links))).toBeUndefined();
	});
});
