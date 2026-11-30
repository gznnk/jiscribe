import { describe, expect, it } from "vitest";

import { listEdgeAnchoredEnds } from "../listEdgeAnchoredEnds";

describe("listEdgeAnchoredEnds", () => {
	it("lists the ends on a side, source before target, and leaves the rest out", () => {
		expect(
			listEdgeAnchoredEnds([
				{
					source: {
						owner: { id: "a" },
						anchor: { kind: "connectPoint", id: "bottomCenter" },
					},
					target: {
						owner: { id: "b" },
						anchor: { kind: "edge", side: "top", t: 0.3 },
					},
				},
				{
					source: { owner: { id: "a" }, anchor: { kind: "center" } },
					target: {
						owner: { id: "c" },
						anchor: { kind: "connectPoint", id: "col:0:left" },
					},
				},
				{
					source: { anchor: { kind: "free", point: { x: 0, y: 0 } } },
					target: {
						owner: { id: "c" },
						anchor: { kind: "edge", side: "left", t: 0.5 },
					},
				},
			]),
		).toEqual([
			{ ownerId: "a", side: "bottom", t: 0.5 },
			{ ownerId: "b", side: "top", t: 0.3 },
			{ ownerId: "c", side: "left", t: 0.5 },
		]);
	});
});
