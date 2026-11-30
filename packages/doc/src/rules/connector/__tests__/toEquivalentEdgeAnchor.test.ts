import { describe, expect, it } from "vitest";

import { toEquivalentEdgeAnchor } from "../toEquivalentEdgeAnchor";

describe("toEquivalentEdgeAnchor", () => {
	it("returns an edge anchor unchanged", () => {
		const anchor = { kind: "edge", side: "left", t: 0.2 } as const;
		expect(toEquivalentEdgeAnchor(anchor)).toBe(anchor);
	});

	it("restates each built-in edge midpoint as the middle of its side", () => {
		expect(
			toEquivalentEdgeAnchor({ kind: "connectPoint", id: "topCenter" }),
		).toEqual({ kind: "edge", side: "top", t: 0.5 });
		expect(
			toEquivalentEdgeAnchor({ kind: "connectPoint", id: "leftCenter" }),
		).toEqual({ kind: "edge", side: "left", t: 0.5 });
	});

	it("returns null for anchors that hold no edge position of their own", () => {
		expect(toEquivalentEdgeAnchor({ kind: "center" })).toBeNull();
		expect(
			toEquivalentEdgeAnchor({ kind: "free", point: { x: 0, y: 0 } }),
		).toBeNull();
		// A declared id: where it sits is the owner type's business, not the edge's.
		expect(
			toEquivalentEdgeAnchor({ kind: "connectPoint", id: "tip" }),
		).toBeNull();
	});
});
