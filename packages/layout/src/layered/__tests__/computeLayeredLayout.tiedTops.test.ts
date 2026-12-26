import { describe, expect, it } from "vitest";

import { computeLayeredLayout } from "../computeLayeredLayout";
import type {
	LayeredLayoutOptions,
	LayoutGraphContainer,
	LayoutGraphEdge,
	LayoutGraphNode,
} from "../types";
import { schemaOf } from "./support/schemaOf";

const boxOf = (
	id: string,
	width: number,
	height: number,
	rest: Partial<LayoutGraphNode> = {},
): LayoutGraphNode => ({ id, width, height, ...rest });

const linksOf = (links: string): LayoutGraphEdge[] =>
	links.split(" ").map((id) => {
		const [sourceId, targetId] = id.split(">");
		return { id, sourceId, targetId };
	});

/** Edges tied to either side of both their boxes, 0.3 of the way down. */
const tiedLinksOf = (links: string): LayoutGraphEdge[] =>
	linksOf(links).map((edge) => ({
		...edge,
		sourceTie: { left: 0.3, right: 0.3 },
		targetTie: { left: 0.3, right: 0.3 },
	}));

/** How far down every box starts, by id, with the layout itself. */
const layOut = (
	nodes: readonly LayoutGraphNode[],
	edges: readonly LayoutGraphEdge[],
	options: LayeredLayoutOptions = {},
	containers: readonly LayoutGraphContainer[] = [],
) => {
	const result = computeLayeredLayout(nodes, edges, options, containers);
	return {
		...result,
		tops: Object.fromEntries(
			result.nodes.map(({ id, bounds }) => [id, bounds.y]),
		),
	};
};

// Heights 153, 78 and 103 in the one rank, 128 and 53 in the other.
const { nodes: TABLES, edges: TABLE_LINKS } = schemaOf(
	"a5 b2 c3 d4 e1",
	"a1>d0 b1>d0 c1>e0",
);

describe("computeLayeredLayout with boxes whose edges are tied to a place", () => {
	it.each([
		["TB", { a: 0, b: 0, c: 0, d: 233, e: 233 }],
		["BT", { a: 208, b: 208, c: 208, d: 0, e: 0 }],
	] as const)("lines a rank up on the top edges in %s", (direction, tops) => {
		expect(layOut(TABLES, TABLE_LINKS, { direction }).tops).toEqual(tops);
	});

	it("leaves the boxes centred where no edge is tied", () => {
		expect(layOut(TABLES, linksOf("a>d b>d c>e")).tops).toEqual({
			a: 0,
			b: 37.5,
			c: 25,
			d: 233,
			e: 270.5,
		});
	});

	it("leaves boxes no edge joins centred on a rank with no tied edge", () => {
		const { tops } = layOut(
			[...TABLES, boxOf("title", 200, 100), boxOf("note", 200, 40)],
			linksOf("a>d b>d c>e"),
		);

		expect(tops).toMatchObject({ title: 26.5, note: 56.5 });
	});

	it("lines a box no edge joins up with the rank it stands in", () => {
		expect(
			layOut([...TABLES, boxOf("title", 200, 40)], TABLE_LINKS).tops.title,
		).toBe(0);
	});

	it.each([
		["does so where self loops are all the tied edges there are", "TB", [0, 0]],
		["leaves the boxes of a sideways flow in their column", "LR", [0, 280]],
	] as const)("%s", (_, direction, [a, b]) => {
		expect(
			layOut([boxOf("a", 100, 200), boxOf("b", 100, 80)], tiedLinksOf("b>b"), {
				direction,
			}).tops,
		).toEqual({ a, b });
	});

	it("leaves a box an edge between the ranks ends on where it is", () => {
		const { tops } = layOut(
			[...TABLES, boxOf("f", 160, 53)],
			[...TABLE_LINKS, ...linksOf("f>e")],
		);

		expect(tops).toMatchObject({ a: 0, b: 0, c: 0, d: 233, e: 270.5, f: 50 });
	});

	it("starts a route at the place on the box as moved", () => {
		const { nodes, edges } = layOut(TABLES, TABLE_LINKS);
		const b = nodes.find(({ id }) => id === "b");
		const route = edges.find(({ id }) => id === "b1>d0");

		expect(route?.points[0].y).toBeCloseTo(
			(b?.bounds.y ?? NaN) + (route?.source.t ?? NaN) * 78,
		);
	});

	it("keeps the boxes inside their container, below its title", () => {
		const nodes = TABLES.map((node) =>
			"abc".includes(node.id) ? { ...node, parentId: "box" } : node,
		);
		const {
			tops,
			containers: [{ bounds }],
		} = layOut(nodes, TABLE_LINKS, {}, [{ id: "box", titleHeight: 28 }]);

		expect(tops.b).toBe(tops.a);
		expect(tops.c).toBe(tops.a);
		expect(tops.a).toBeGreaterThanOrEqual(bounds.y + 28);
	});

	it("leaves a box whose visual margin would reach past the top of the rank", () => {
		const { tops } = layOut(
			[
				boxOf("a", 100, 200),
				boxOf("b", 100, 40, { visualMargin: { top: 30 } }),
				boxOf("c", 100, 60),
				boxOf("d", 100, 40),
			],
			tiedLinksOf("a>d b>d c>d"),
		);

		expect(tops).toMatchObject({ a: 0, b: 80, c: 0 });
	});

	describe("beside low boxes, whose routes and labels bend within the rank", () => {
		// "low" and "goal" boxes are 50 high in ranks 400 high, so their routes may bend
		// anywhere in the 370 between them, of which the gap between the ranks is only 20.
		const SIZES = {
			tall: [200, 400],
			short: [200, 100],
			low: [100, 50],
			goal: [100, 50],
		};
		const boxes = (ids: string): LayoutGraphNode[] =>
			ids.split(" ").map((id) => {
				const [width, height] = SIZES[id.slice(0, -1) as keyof typeof SIZES];
				return boxOf(id, width, height);
			});

		it("leaves a box that would come to stand on a route", () => {
			const { tops } = layOut(
				boxes("goal0 goal1 tall1 low0 tall0 short1 low2 short0 low1"),
				[
					...linksOf("low0>goal0 low1>goal0 low1>goal1 low2>goal1"),
					...tiedLinksOf("tall0>tall1 short0>short1 tall0>short1"),
				],
				{ rankSpacing: 20 },
			);

			expect(tops).toMatchObject({
				tall0: 0,
				short0: 0,
				tall1: 420,
				short1: 570,
			});
		});

		it("leaves a box that would come to stand on a label", () => {
			const label = { width: 160, height: 20 };
			const { tops } = layOut(
				boxes("tall0 low0 short1 low2 goal2 goal0 short0 tall1 low1"),
				[
					{ ...linksOf("low0>goal0")[0], label },
					...linksOf("low1>goal0 low1>goal2"),
					{ ...linksOf("low2>goal2")[0], label },
					...tiedLinksOf("short0>short1 tall0>short1 short0>tall1"),
				],
				{ rankSpacing: 20 },
			);

			expect(tops).toMatchObject({
				tall0: 0,
				short0: 0,
				tall1: 440,
				short1: 590,
			});
		});
	});
});
