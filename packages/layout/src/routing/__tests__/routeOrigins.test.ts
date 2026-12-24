import { describe, expect, it } from "vitest";

import { EDGE_ROUTE_MARGIN } from "../edgeRoutingCosts";
import type { EndCandidate, PreparedEdge } from "../search/EdgeRouter";
import { collectOrigins } from "../search/routeOrigins";

/** More than one call can take as arguments, so a spread of as many throws. */
const OVER_ARGUMENT_LIMIT = 200_000;

describe("collectOrigins", () => {
	it("frames more origins than a call can take as arguments", () => {
		// Each end adds two origins, its anchor and its tip.
		const sources: EndCandidate[] = [];
		for (let index = 0; index < OVER_ARGUMENT_LIMIT / 2; index += 1) {
			sources.push({
				side: "bottom",
				t: 0.5,
				anchor: { x: index, y: 0 },
				tip: { x: index, y: 20 },
				outward: 2,
				sideCost: 0,
				endKey: "end",
				isTied: false,
			});
		}
		const prepared = [
			{ sources, targets: [] as EndCandidate[] } as PreparedEdge,
		];

		const { origins } = collectOrigins([], [], prepared);

		const reach = EDGE_ROUTE_MARGIN * 2;
		expect(origins).toHaveLength(OVER_ARGUMENT_LIMIT + 4);
		expect(origins.slice(-4)).toEqual([
			{ x: -reach, y: -reach },
			{ x: OVER_ARGUMENT_LIMIT / 2 - 1 + reach, y: -reach },
			{ x: -reach, y: 20 + reach },
			{ x: OVER_ARGUMENT_LIMIT / 2 - 1 + reach, y: 20 + reach },
		]);
	});
});
