import { describe, expect, it } from "vitest";

import { routeEdgesCountingWork } from "../routeEdgesAroundNodes";
import type { RoutableEdge, RoutableNode } from "../types";

const box = (id: string, x: number, y: number): RoutableNode => ({
	id,
	bounds: { x, y, width: 60, height: 40 },
});

const edge = (
	id: string,
	sourceId: string,
	targetId: string,
): RoutableEdge => ({ id, sourceId, targetId });

describe("the work limit of routeEdgesCountingWork", () => {
	// m stands between a and b, u straight above it: "around" goes over m, across the way
	// of "down", until it is routed again.
	const nodes = [
		box("a", 0, 0),
		box("b", 300, 0),
		box("u", 150, -120),
		box("m", 150, 0),
	];
	const edges = [edge("around", "a", "b"), edge("down", "u", "m")];

	it("leaves the edges still to come without a route once it is reached", () => {
		const { edges: routed, unroutedEdgeIds } = routeEdgesCountingWork(
			nodes,
			[...edges, edge("loop", "a", "a"), edge("last", "a", "u")],
			{},
			1,
		);

		expect(routed.map(({ id }) => id)).toEqual(["around"]);
		expect(unroutedEdgeIds).toEqual(["down", "loop", "last"]);
	});

	it("routes no edge again past it", () => {
		const sideOfAround = (workLimit: number) => {
			const result = routeEdgesCountingWork(nodes, edges, {}, workLimit);
			expect(result.unroutedEdgeIds).toEqual([]);
			return result.edges[0].source.side;
		};
		const ofFirstEdge = routeEdgesCountingWork(nodes, edges, {}, 1);

		expect(sideOfAround(ofFirstEdge.searchedStateCount + 1)).not.toBe("bottom");
		expect(sideOfAround(Infinity)).toBe("bottom");
	});
});
