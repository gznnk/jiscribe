import { describe, expect, it } from "vitest";

import { groupCycles } from "../groupCycles";

const sortEach = (groups: readonly (readonly number[])[]): number[][] =>
	groups.map((group) => [...group].sort((a, b) => a - b));

describe("groupCycles", () => {
	it("leaves every node of a graph with no cycle alone, those an edge leads from first", () => {
		expect(
			groupCycles(4, [
				[3, 1],
				[1, 0],
				[3, 0],
				[0, 2],
			]),
		).toEqual([[3], [1], [0], [2]]);
	});

	it("puts the nodes of a cycle together, before what they lead to", () => {
		const groups = groupCycles(6, [
			[4, 0],
			[0, 1],
			[1, 2],
			[2, 0],
			[2, 3],
			[3, 5],
			[5, 3],
		]);

		expect(sortEach(groups)).toEqual([[4], [0, 1, 2], [3, 5]]);
	});

	it("tells an edge from a node to itself and one given twice from a cycle of several", () => {
		expect(
			groupCycles(2, [
				[1, 1],
				[1, 0],
				[1, 0],
			]),
		).toEqual([[1], [0]]);
	});

	it("takes a chain longer than the call stack", () => {
		const count = 100_000;
		const chain = Array.from(
			{ length: count - 1 },
			(_, node) => [node + 1, node] as const,
		);

		expect(groupCycles(count, chain)).toHaveLength(count);
		expect(groupCycles(count, [...chain, [0, count - 1]])).toHaveLength(1);
	});

	it("groups the nodes that reach each other, in an order the edges keep, whatever the graph", () => {
		let state = 1;
		const pick = (count: number): number => {
			state = (state * 1664525 + 1013904223) % 2 ** 32;
			return Math.floor((state / 2 ** 32) * count);
		};
		for (let round = 0; round < 200; round += 1) {
			const count = 1 + pick(9);
			const edges = Array.from(
				{ length: pick(14) },
				() => [pick(count), pick(count)] as const,
			);
			const collectReached = (start: number): Set<number> => {
				const reached = new Set([start]);
				// Walking a set also yields what is added to it on the way.
				for (const node of reached) {
					for (const [from, to] of edges) {
						if (from === node) {
							reached.add(to);
						}
					}
				}
				return reached;
			};
			const reachedFrom = Array.from({ length: count }, (_, node) =>
				collectReached(node),
			);

			const groups = groupCycles(count, edges);

			expect(groups.flat().sort((a, b) => a - b)).toEqual(
				reachedFrom.map((_, node) => node),
			);
			const groupOf = (node: number): number =>
				groups.findIndex((group) => group.includes(node));
			for (const [a, reached] of reachedFrom.entries()) {
				for (const [b, reachedBack] of reachedFrom.entries()) {
					expect(groupOf(a) === groupOf(b)).toBe(
						reached.has(b) && reachedBack.has(a),
					);
				}
			}
			for (const [from, to] of edges) {
				expect(groupOf(from)).toBeLessThanOrEqual(groupOf(to));
			}
		}
	});
});
