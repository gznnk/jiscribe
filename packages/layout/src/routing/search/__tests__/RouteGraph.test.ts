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
	const originsOnLines = origins.map(
		({ x, y }) =>
			[indexOfGridLine(lines.xs, x), indexOfGridLine(lines.ys, y)] as const,
	);
	const build = (span: GridSpan): RouteGraph =>
		buildRouteGraph(
			lines,
			obstacles.map(({ box }) => box),
			Int32Array.from(originsOnLines.flat()),
			span,
		);
	const whole: GridSpan = {
		left: 0,
		right: lines.xs.length - 1,
		top: 0,
		bottom: lines.ys.length - 1,
	};
	const wholeGraph = build(whole);

	it("has a node at every point of interest and wherever two of their lines cross", () => {
		const keyOf = (xi: number, yi: number): string => `${xi},${yi}`;
		/** Whether the step between two neighbouring points keeps out of the boxes and off their edges. */
		const isOpen = (xi: number, yi: number, toXi: number, toYi: number) => {
			const x = (lines.xs[xi] + lines.xs[toXi]) / 2;
			const y = (lines.ys[yi] + lines.ys[toYi]) / 2;
			return obstacles.every(
				({ box }) =>
					x < box.left || x > box.right || y < box.top || y > box.bottom,
			);
		};
		const across = new Set<string>();
		const upDown = new Set<string>();
		for (const [originXi, originYi] of originsOnLines) {
			for (const [stepX, stepY] of [
				[1, 0],
				[0, 1],
				[-1, 0],
				[0, -1],
			]) {
				const onLine = stepX === 0 ? upDown : across;
				let xi = originXi;
				let yi = originYi;
				while (
					xi + stepX in lines.xs &&
					yi + stepY in lines.ys &&
					isOpen(xi, yi, xi + stepX, yi + stepY)
				) {
					onLine.add(keyOf(xi, yi));
					xi += stepX;
					yi += stepY;
					onLine.add(keyOf(xi, yi));
				}
			}
		}
		const expected = new Set([
			...originsOnLines.map(([xi, yi]) => keyOf(xi, yi)),
			...[...across].filter((key) => upDown.has(key)),
		]);

		const { nodeXi, nodeYi } = wholeGraph;
		expect(
			[...nodeXi].map((xi, node) => keyOf(xi, nodeYi[node])).sort(),
		).toEqual([...expected].sort());
	});

	it("gives, for a span of the lines, the nodes and links the whole graph has in it", () => {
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
