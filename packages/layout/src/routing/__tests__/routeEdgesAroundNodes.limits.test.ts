import { describe, expect, it } from "vitest";

import {
	type RoutingLimits,
	routeEdgesCountingWork,
} from "../routeEdgesAroundNodes";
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

/** No limit but the ones given. */
const limitedBy = (limits: Partial<RoutingLimits>): RoutingLimits => ({
	searchedStates: Infinity,
	buildWork: Infinity,
	...limits,
});

describe("the limits of routeEdgesCountingWork", () => {
	// m stands between a and b, u straight above it: "around" goes over m, across the way
	// of "down", until it is routed again.
	const nodes = [
		box("a", 0, 0),
		box("b", 300, 0),
		box("u", 150, -120),
		box("m", 150, 0),
	];
	const edges = [edge("around", "a", "b"), edge("down", "u", "m")];

	it("leaves the edges still to come without a route once it has searched as many states as it may", () => {
		const { edges: routed, unroutedEdgeIds } = routeEdgesCountingWork(
			nodes,
			[...edges, edge("loop", "a", "a"), edge("last", "a", "u")],
			{},
			limitedBy({ searchedStates: 1 }),
		);

		expect(routed.map(({ id }) => id)).toEqual(["around"]);
		expect(unroutedEdgeIds).toEqual(["down", "loop", "last"]);
	});

	it("routes no edge again past those", () => {
		const routeWithin = (searchedStates: number) =>
			routeEdgesCountingWork(nodes, edges, {}, limitedBy({ searchedStates }));
		// Reached while the last edge is routed the first time.
		let searchedStates = 1;
		while (routeWithin(searchedStates).unroutedEdgeIds.length > 0) {
			searchedStates += 1;
		}

		expect(routeWithin(searchedStates).edges[0].source.side).not.toBe("bottom");
		expect(routeWithin(Infinity).edges[0].source.side).toBe("bottom");
	});

	it("leaves the graph the edges are searched on out of those", () => {
		const { unroutedEdgeIds, workCount } = routeEdgesCountingWork(
			nodes,
			edges,
			{},
			limitedBy({ searchedStates: 500 }),
		);

		expect(workCount).toBeGreaterThan(1_000);
		expect(unroutedEdgeIds).toEqual([]);
	});

	it("leaves the edges that need another graph without a route once it has built as much as it may, and no others", () => {
		const { edges: routed, unroutedEdgeIds } = routeEdgesCountingWork(
			nodes,
			[...edges, edge("back", "b", "a")],
			// Over m, so that "down" is searched on a graph without it.
			{ obstacles: [{ x: 170, y: 10, width: 20, height: 20 }] },
			limitedBy({ buildWork: 1 }),
		);

		expect(routed.map(({ id }) => id)).toEqual(["around", "back"]);
		expect(unroutedEdgeIds).toEqual(["down"]);
	});

	it("leaves an edge without a route, once it has, rather than take it out of the frame its ends share", () => {
		// Inside the frame the way runs below the tall box, further down than the first
		// graph reaches; that graph has one over the frame's top.
		const routeWithin = (buildWork: number) =>
			routeEdgesCountingWork(
				[
					box("a", 40, 24),
					box("b", 500, 24),
					{ id: "tall", bounds: { x: 300, y: 24, width: 100, height: 400 } },
				],
				[edge("inside", "a", "b")],
				{ borders: [{ x: 0, y: 0, width: 700, height: 800 }] },
				limitedBy({ buildWork }),
			);

		expect(routeWithin(Infinity).edges[0].points.every(({ y }) => y > 0)).toBe(
			true,
		);
		expect(routeWithin(1).unroutedEdgeIds).toEqual(["inside"]);
	});
});
