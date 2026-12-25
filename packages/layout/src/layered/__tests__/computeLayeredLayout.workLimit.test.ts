import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { schemaOf } from "./support/schemaOf";
import type * as routing from "../../routing/routeEdgesAroundNodes";
import { routeEdgesCountingWork } from "../../routing/routeEdgesAroundNodes";
import { computeLayeredLayout } from "../computeLayeredLayout";

/** How much work every routing says it took, whatever it did. */
const reported = vi.hoisted(() => ({ workCount: 0 }));
/** What every routing is given in place of the limits asked for, where set. */
const given = vi.hoisted((): { limits?: routing.RoutingLimits } => ({}));

vi.mock("../../routing/routeEdgesAroundNodes", async (importOriginal) => {
	const original = await importOriginal<typeof routing>();
	return {
		...original,
		routeEdgesCountingWork: vi.fn<typeof original.routeEdgesCountingWork>(
			(nodes, edges, options, limits) => ({
				...original.routeEdgesCountingWork(
					nodes,
					edges,
					options,
					given.limits ?? limits,
				),
				...reported,
			}),
		),
	};
});

describe("the rounds computeLayeredLayout widens a rank in", () => {
	beforeEach(() => {
		vi.mocked(routeEdgesCountingWork).mockClear();
	});

	it.each([
		["go on up to a million states of work", 1_000_000, 266],
		["end after a pass that took more", 1_000_001, 250],
	])("%s", (_, workCount, x) => {
		reported.workCount = workCount;
		// Two lanes between a and d, which the room given from the start has not.
		const { nodes, edges } = schemaOf("a5 b3 c5 d3", "c1>d1 d2>c0 c3>a4");
		const laidOut = computeLayeredLayout(nodes, edges);

		expect(laidOut.nodes.find(({ id }) => id === "d")?.bounds.x).toBe(x);
		expect(routeEdgesCountingWork).toHaveBeenCalledTimes(x === 250 ? 1 : 2);
	});
});

describe("the limits computeLayeredLayout sets the routing", () => {
	afterEach(() => {
		given.limits = undefined;
	});

	it("are twenty million states searched and a billion of build work, the edges left without a route named", () => {
		given.limits = { searchedStates: 1, buildWork: Infinity };
		const { nodes, edges } = schemaOf("a5 b3 c5 d3", "c1>d1 d2>c0 c3>a4");
		const laidOut = computeLayeredLayout(nodes, edges);

		expect(vi.mocked(routeEdgesCountingWork).mock.lastCall?.[3]).toEqual({
			searchedStates: 20_000_000,
			buildWork: 1_000_000_000,
		});
		expect(laidOut.edges).toHaveLength(1);
		expect(laidOut.unroutedEdgeIds).toEqual(edges.slice(1).map(({ id }) => id));
	});
});
