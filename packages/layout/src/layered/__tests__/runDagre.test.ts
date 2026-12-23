import { describe, expect, it } from "vitest";

import { runDagre } from "../runDagre";

const options = { direction: "TB", nodeSpacing: 80, rankSpacing: 80 } as const;

const box = (id: string, parentId?: string) => ({
	id,
	width: 160,
	height: 80,
	...(parentId === undefined ? {} : { parentId }),
});

const edge = (sourceId: string, targetId: string) => ({
	id: `${sourceId}-${targetId}`,
	sourceId,
	targetId,
});

describe("runDagre", () => {
	it("lists on each rank what stands between a container's sides and what does not", () => {
		const { ranks } = runDagre(
			[box("a"), box("b", "inner"), box("x"), box("c", "outer"), box("y")],
			[edge("a", "b"), edge("a", "x"), edge("b", "c"), edge("x", "y")],
			options,
			[{ id: "outer" }, { id: "inner", parentId: "outer" }],
		);

		// Each box with the containers whose sides stand around it on its rank.
		const containersByNode = new Map<string, string[]>();
		for (const items of ranks) {
			const open: string[] = [];
			for (const item of items) {
				if (item.kind === "containerStart") {
					open.push(item.id);
				} else if (item.kind === "containerEnd") {
					expect(open.pop()).toBe(item.id);
				} else if (item.kind === "node") {
					containersByNode.set(item.id, [...open]);
				}
			}
			expect(open).toEqual([]);
		}
		expect(Object.fromEntries(containersByNode)).toEqual({
			a: [],
			b: ["outer", "inner"],
			x: [],
			c: ["outer"],
			y: [],
		});
	});

	it("lists every point of a route on the rank it passes, those of a back edge as well", () => {
		const { nodes, edges, ranks } = runDagre(
			[box("a"), box("b"), box("c"), box("d")],
			[edge("a", "b"), edge("b", "c"), edge("c", "d"), edge("d", "a")],
			options,
			[],
		);

		const centreById = new Map(
			nodes.map(({ id, bounds }) => [id, bounds.y + bounds.height / 2]),
		);
		const passed = ranks.flatMap((items) => {
			const boxOnRank = items.find((item) => item.kind === "node");
			return items.flatMap((item) => {
				if (item.kind !== "route" || boxOnRank?.kind !== "node") {
					return [];
				}
				const { points } = edges.find(
					({ edge: routed }) => routed === item.edge,
				) as (typeof edges)[number];
				expect(points[item.pointIndex].y).toBe(centreById.get(boxOnRank.id));
				return [`${item.edge.id} past ${boxOnRank.id}`];
			});
		});
		expect(passed).toEqual(["d-a past b", "d-a past c"]);
	});
});
