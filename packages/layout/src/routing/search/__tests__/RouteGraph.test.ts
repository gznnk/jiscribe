import { convertRectToBoundingBox } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { EDGE_ROUTE_MARGIN } from "../../edgeRoutingCosts";
import { type RouteGraph, buildRouteGraph } from "../RouteGraph";
import {
	type GridSpan,
	createRouteLines,
	indexOfGridLine,
	toGridLines,
} from "../RouteGrid";
import { collectOrigins } from "../routeOrigins";

/** Every link between two nodes within `span`: the two, the direction, and its cost. */
const listLinksWithin = (graph: RouteGraph, span: GridSpan): string[] => {
	const { nodeXi, nodeYi, neighbours, linkCosts } = graph;
	const isWithin = (node: number): boolean =>
		nodeXi[node] >= span.left &&
		nodeXi[node] <= span.right &&
		nodeYi[node] >= span.top &&
		nodeYi[node] <= span.bottom;
	const placeOf = (node: number): string => `${nodeXi[node]},${nodeYi[node]}`;
	return [...neighbours].flatMap((next, link) => {
		const node = Math.floor(link / 4);
		return next >= 0 && isWithin(node) && isWithin(next)
			? [
					`${placeOf(node)} > ${placeOf(next)} (${link % 4}): ${linkCosts[link]}`,
				]
			: [];
	});
};

describe("buildRouteGraph", () => {
	it("gives, for a span of the lines, the nodes and links the whole graph has in it", () => {
		const obstacles = [
			{ x: 0, y: 0, width: 100, height: 60 },
			{ x: 180, y: 40, width: 60, height: 100 },
			{ x: 40, y: 160, width: 160, height: 40 },
		].map((rect, index) => ({
			index,
			rect,
			box: convertRectToBoundingBox(rect),
			isLabel: false,
		}));
		const borders = [{ left: -20, top: -20, right: 260, bottom: 150 }];
		const { origins, xs, ys } = collectOrigins(obstacles, borders, []);
		const lines = createRouteLines(
			toGridLines(xs),
			toGridLines(ys),
			borders,
			EDGE_ROUTE_MARGIN,
		);
		const build = (span: GridSpan): RouteGraph =>
			buildRouteGraph(
				lines,
				obstacles.map(({ box }) => box),
				Int32Array.from(
					origins.flatMap(({ x, y }) => [
						indexOfGridLine(lines.xs, x),
						indexOfGridLine(lines.ys, y),
					]),
				),
				span,
			);
		const whole: GridSpan = {
			left: 0,
			right: lines.xs.length - 1,
			top: 0,
			bottom: lines.ys.length - 1,
		};
		const wholeGraph = build(whole);

		for (const span of [
			whole,
			{ ...whole, left: 4, top: 3 },
			{ left: 2, right: whole.right - 5, top: 1, bottom: whole.bottom - 6 },
			{ ...whole, left: 6, right: 6 },
		]) {
			const graph = build(span);
			const links = listLinksWithin(graph, whole);

			expect(links).toEqual(listLinksWithin(wholeGraph, span));
			expect(links.length).toBeGreaterThan(0);
			expect(graph.fullNodeCount).toBe(wholeGraph.nodeXi.length);
		}
	});
});
