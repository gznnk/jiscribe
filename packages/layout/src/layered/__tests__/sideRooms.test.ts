import { describe, expect, it } from "vitest";

import { createLayoutAxis } from "../../shared/LayoutAxis";
import type { LayoutArrowhead, LayoutEndTie } from "../../shared/types";
import type { DagreRankItem } from "../runDagre";
import {
	addSideRooms,
	calcArrowheadRooms,
	calcLackingRooms,
	growVisualMargins,
} from "../sideRooms";
import type { LaidOutEdge, LayoutGraphEdge, LayoutGraphNode } from "../types";

// Ranks from top to bottom, so a rank's neighbours stand left and right of a box.
const axis = createLayoutAxis("TB");

type EdgeEnd = { tie?: LayoutEndTie; arrowhead?: LayoutArrowhead };

const arrowheadOf = (length: number): LayoutArrowhead => ({
	length,
	halfWidth: 9,
});

const tied = (tie: LayoutEndTie, arrowheadLength?: number): EdgeEnd => ({
	tie,
	...(arrowheadLength !== undefined
		? { arrowhead: arrowheadOf(arrowheadLength) }
		: {}),
});

const edge = (
	id: string,
	source: EdgeEnd = {},
	target: EdgeEnd = {},
): LayoutGraphEdge => ({
	id,
	sourceId: "a",
	targetId: "b",
	sourceTie: source.tie,
	sourceArrowhead: source.arrowhead,
	targetTie: target.tie,
	targetArrowhead: target.arrowhead,
});

describe("calcArrowheadRooms", () => {
	const roomsFor = (...edges: LayoutGraphEdge[]) =>
		Object.fromEntries(calcArrowheadRooms(edges, 80, axis));

	it("keeps what an arrowhead and the clearance past it take beyond half the node spacing, on the sides its tie gives", () => {
		expect(
			roomsFor(
				edge("e", tied({ left: 0.5, right: 0.5 }, 40), tied({ left: 0.5 }, 37)),
			),
		).toEqual({ a: { start: 8, end: 8 }, b: { start: 5, end: 0 } });
	});

	it("keeps none for one that fits in half the node spacing, for an end without an arrowhead, or for a free one", () => {
		expect(
			roomsFor(
				edge("e", tied({ left: 0.5, right: 0.5 }, 32), tied({ left: 0.5 })),
				edge("free", { arrowhead: arrowheadOf(60) }),
			),
		).toEqual({});
	});

	it("keeps none for an end that can be met on both sides facing the ranks", () => {
		const ratios = { left: 0.5, right: 0.5 };
		expect(
			roomsFor(
				edge(
					"e",
					tied({ ...ratios, top: 0.5, bottom: 0.5 }, 40),
					tied({ ...ratios, top: 0.5 }, 40),
				),
			),
		).toEqual({ b: { start: 8, end: 8 } });
	});

	it("goes by the longest of several on a side", () => {
		expect(
			roomsFor(
				edge("e1", tied({ right: 0.2 }, 40)),
				edge("e2", tied({ right: 0.4 }, 50)),
				edge("e3", tied({ right: 0.6 }, 45)),
			),
		).toEqual({ a: { start: 0, end: 18 } });
	});
});

describe("calcLackingRooms", () => {
	// 80px apart on one rank, each 200px high.
	const nodes: LayoutGraphNode[] = ["a", "b"].map((id) => ({
		id,
		width: 100,
		height: 200,
	}));
	const laidOutNodes = nodes.map(({ id, width, height }, index) => ({
		id,
		bounds: { x: index * 180, y: 0, width, height },
	}));
	const ranks: DagreRankItem[][] = [
		[
			{ kind: "node", id: "a" },
			{ kind: "route", edge: edge("e1"), pointIndex: 1 },
			{ kind: "node", id: "b" },
		],
	];
	/** A route out of a's right side and into b's left, down x `x` between the two heights. */
	const through = (
		id: string,
		x: number,
		fromY: number,
		toY: number,
	): LaidOutEdge => ({
		id,
		source: { side: "right", t: fromY / 200 },
		target: { side: "left", t: toY / 200 },
		points: [
			{ x, y: fromY },
			{ x, y: toY },
		],
	});
	const roomsFor = (
		laidOutEdges: readonly LaidOutEdge[],
		{
			edges = laidOutEdges.map(({ id }) => edge(id)),
			givenNodes = nodes,
		}: { edges?: LayoutGraphEdge[]; givenNodes?: LayoutGraphNode[] } = {},
	) =>
		Object.fromEntries(
			calcLackingRooms(
				{ nodes: laidOutNodes, edges: laidOutEdges },
				ranks,
				givenNodes,
				edges,
				axis,
			),
		);
	const abreast = (count: number): LaidOutEdge[] =>
		Array.from({ length: count }, (_, index) =>
			through(`e${index + 1}`, 120 + index * 10, 10 + index * 5, 190),
		);
	const eightEach = { a: { start: 0, end: 8 }, b: { start: 8, end: 0 } };

	it("asks for a lane between every two routes abreast and beside each box, half from either", () => {
		// 80px hold 5 lanes: 4 routes. A fifth lacks a whole one.
		expect(roomsFor(abreast(4))).toEqual({});
		expect(roomsFor(abreast(5))).toEqual(eightEach);
	});

	it("keeps the first route off a box as far as the longest arrowhead on that side takes, a free end's and a self loop's as well", () => {
		// 40 and the clearance past it, two lanes, and one more off the other box.
		const right = tied({ right: 0.5 }, 40);
		const routes = abreast(3);
		expect(
			roomsFor(routes, {
				edges: [
					edge("e1", right),
					edge("e2", tied({ right: 0.1 }, 20)),
					edge("e3"),
				],
			}),
		).toEqual(eightEach);
		expect(
			roomsFor(routes, {
				edges: [
					edge("e1", { arrowhead: arrowheadOf(40) }),
					edge("e2"),
					edge("e3"),
				],
			}),
		).toEqual(eightEach);
		expect(
			roomsFor(routes, {
				edges: [
					edge("e1", {}, { arrowhead: arrowheadOf(40) }),
					edge("e2"),
					edge("e3"),
				],
			}),
		).toEqual(eightEach);
		expect(
			roomsFor(routes, {
				edges: [
					edge("e1"),
					edge("e2"),
					edge("e3"),
					{ ...edge("loop", right), targetId: "a" },
				],
			}),
		).toEqual(eightEach);
	});

	it("measures between the boxes with their visual margins", () => {
		expect(
			roomsFor(abreast(4), {
				givenNodes: [{ ...nodes[0], visualMargin: { right: 16 } }, nodes[1]],
			}),
		).toEqual(eightEach);
	});

	it("counts no two routes that only meet end to end as abreast", () => {
		expect(
			roomsFor([
				...abreast(3),
				through("upper", 150, 10, 100),
				through("lower", 150, 100, 190),
			]),
		).toEqual({});
	});

	it("asks for nothing where no route runs beside the boxes, however long the arrowheads", () => {
		const above: LaidOutEdge = {
			id: "above",
			source: { side: "top", t: 0.5 },
			target: { side: "top", t: 0.5 },
			points: [
				{ x: 50, y: -40 },
				{ x: 140, y: -40 },
				{ x: 140, y: -400 },
				{ x: 230, y: -400 },
			],
		};
		const around: LaidOutEdge = {
			id: "around",
			source: { side: "left", t: 0.5 },
			target: { side: "right", t: 0.5 },
			points: [
				{ x: -60, y: 100 },
				{ x: -60, y: 260 },
				{ x: 340, y: 260 },
				{ x: 340, y: 100 },
			],
		};
		expect(
			roomsFor([above, around], {
				edges: [
					edge("above"),
					edge("around"),
					{ ...edge("loop", tied({ right: 0.5 }, 90)), targetId: "a" },
				],
			}),
		).toEqual({});
	});
});

describe("growing the margins by the rooms", () => {
	it("adds up the rooms of two rounds and puts them on top of the margins given", () => {
		const captioned: LayoutGraphNode = {
			id: "a",
			width: 100,
			height: 50,
			visualMargin: { bottom: 20, left: 5 },
		};
		const plain: LayoutGraphNode = { id: "b", width: 100, height: 50 };
		const rooms = addSideRooms(
			new Map([["a", { start: 3, end: 0 }]]),
			new Map([
				["a", { start: 4, end: 6 }],
				["b", { start: 0, end: 2 }],
			]),
		);

		expect(
			growVisualMargins([captioned, plain, { ...plain, id: "c" }], rooms, axis),
		).toEqual([
			{ ...captioned, visualMargin: { bottom: 20, left: 12, right: 6 } },
			{ ...plain, visualMargin: { left: 0, right: 2 } },
			{ ...plain, id: "c" },
		]);
	});
});
