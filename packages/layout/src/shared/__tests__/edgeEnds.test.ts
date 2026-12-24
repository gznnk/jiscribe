import { describe, expect, it } from "vitest";

import { type EdgeEnds, listTiedSpots, requireEdgeEnds } from "../edgeEnds";

const arrowhead = { length: 10, halfWidth: 4 };

describe("requireEdgeEnds", () => {
	it("lets through free ends, and ties and arrowheads at the very ends of what is allowed", () => {
		expect(() => {
			requireEdgeEnds({}, "edge e");
			requireEdgeEnds(
				{
					sourceTie: { left: 0, right: 1 },
					targetTie: { top: 0.5 },
					targetArrowhead: { length: 0, halfWidth: 0 },
				},
				"edge e",
			);
		}).not.toThrow();
	});

	it.each<[string, EdgeEnds]>([
		["sourceTie that gives no side", { sourceTie: {} }],
		["targetTie that gives no side", { targetTie: {} }],
		["sourceTie.left", { sourceTie: { right: 0.5, left: -0.1 } }],
		["targetTie.top", { targetTie: { top: 1.1 } }],
		["sourceTie.right", { sourceTie: { right: Number.NaN } }],
		[
			"sourceArrowhead.length",
			{ sourceArrowhead: { ...arrowhead, length: -1 } },
		],
		[
			"targetArrowhead.halfWidth",
			{ targetArrowhead: { ...arrowhead, halfWidth: Number.NaN } },
		],
		[
			"sourceArrowhead.length",
			{ sourceArrowhead: { ...arrowhead, length: Infinity } },
		],
	])("refuses a %s, naming what it is of", (what, ends) => {
		expect(() => requireEdgeEnds(ends, "edge e7")).toThrow(
			`edge e7 has a ${what}`,
		);
	});
});

describe("listTiedSpots", () => {
	it("gives a spot on every side of the tie, each with the end's arrowhead", () => {
		expect(listTiedSpots({ left: 0.25, right: 0.75 }, arrowhead)).toEqual([
			{ side: "right", t: 0.75, arrowhead },
			{ side: "left", t: 0.25, arrowhead },
		]);
	});

	it("gives none for a free end", () => {
		expect(listTiedSpots(undefined, arrowhead)).toEqual([]);
	});
});
