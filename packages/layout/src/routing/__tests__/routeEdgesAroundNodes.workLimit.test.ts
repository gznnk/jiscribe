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

describe("the search limit of routeEdgesCountingWork", () => {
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
		const routeWithin = (searchLimit: number) =>
			routeEdgesCountingWork(nodes, edges, {}, searchLimit);
		// Reached while the last edge is routed the first time.
		let searchLimit = 1;
		while (routeWithin(searchLimit).unroutedEdgeIds.length > 0) {
			searchLimit += 1;
		}

		expect(routeWithin(searchLimit).edges[0].source.side).not.toBe("bottom");
		expect(routeWithin(Infinity).edges[0].source.side).toBe("bottom");
	});

	it("leaves the graph the edges are searched on out of the count", () => {
		const { unroutedEdgeIds, workCount } = routeEdgesCountingWork(
			nodes,
			edges,
			{},
			500,
		);

		expect(workCount).toBeGreaterThan(1_000);
		expect(unroutedEdgeIds).toEqual([]);
	});
});
