import { convertRectToBoundingBox, type Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { calcAnchorPoint } from "../../shared/calcAnchorPoint";
import type { LayoutArrowhead, LayoutEndTie } from "../../shared/types";
import { listEndCandidates } from "../endCandidates";
import { routeEdgesAroundNodes } from "../routeEdgesAroundNodes";
import type {
	DrawnPath,
	EdgeRoutingOptions,
	RoutableEdge,
	RoutableNode,
} from "../types";

const box = (
	id: string,
	x: number,
	y: number,
	width = 100,
	height = 100,
): RoutableNode => ({ id, bounds: { x, y, width, height } });

/** Tied `ratio` of the way down both upright sides, as a table's column is. */
const columnTie = (ratio: number): LayoutEndTie => ({
	left: ratio,
	right: ratio,
});

const edge = (
	id: string,
	sourceId: string,
	targetId: string,
	ends: Omit<RoutableEdge, "id" | "sourceId" | "targetId" | "label"> = {},
): RoutableEdge => ({ id, sourceId, targetId, ...ends });

/** The whole path of each edge routed as [x, y] pairs, both ends included, by edge id. */
const route = (
	nodes: readonly RoutableNode[],
	edges: readonly RoutableEdge[],
	options: EdgeRoutingOptions = {},
): Record<string, [number, number][]> => {
	const boundsOf = (id: string): Rect =>
		(nodes.find((node) => node.id === id) as RoutableNode).bounds;
	const { edges: routed } = routeEdgesAroundNodes(nodes, edges, options);
	return Object.fromEntries(
		routed.map(({ id, source, target, points }) => {
			const { sourceId, targetId } = edges.find(
				(given) => given.id === id,
			) as RoutableEdge;
			const path = [
				calcAnchorPoint(boundsOf(sourceId), source),
				...points,
				calcAnchorPoint(boundsOf(targetId), target),
			];
			return [id, path.map(({ x, y }): [number, number] => [x, y])];
		}),
	);
};

const drawnPath = (
	points: readonly (readonly [number, number])[],
	arrowheads: Pick<DrawnPath, "sourceArrowhead" | "targetArrowhead"> = {},
): DrawnPath => ({ points: points.map(([x, y]) => ({ x, y })), ...arrowheads });

const ARROWHEAD: LayoutArrowhead = { length: 40, halfWidth: 9 };

describe("routeEdgesAroundNodes with tied ends", () => {
	it.each([
		["right of", 300, 0, "right", "left"],
		["left of", -300, 0, "left", "right"],
		["below and right of", 60, 300, "left", "left"],
	] as const)(
		"puts each end where it is tied, on the side the route is best from, to a box %s its own",
		(_, x, y, sourceSide, targetSide) => {
			const { edges } = routeEdgesAroundNodes(
				[box("a", 0, 0), box("b", x, y)],
				[
					edge("e", "a", "b", {
						sourceTie: columnTie(0.2),
						targetTie: columnTie(0.7),
					}),
				],
			);

			expect(edges).toHaveLength(1);
			expect(edges[0]).toMatchObject({
				source: { side: sourceSide, t: 0.2 },
				target: { side: targetSide, t: 0.7 },
			});
		},
	);

	it("leaves from the one side a tie gives, though the other box is on the other side", () => {
		const { e } = route(
			[box("a", 0, 0), box("b", 300, 0)],
			[edge("e", "a", "b", { sourceTie: { left: 0.2 } })],
		);

		expect(e.slice(0, 2)).toEqual([
			[0, 20],
			[-30, 20],
		]);
	});

	it.each([
		["the margin out with no arrowhead", undefined, 300, 30],
		["the margin out where the arrowhead ends short of it", 10, 300, 30],
		["the clearance past a longer arrowhead", 40, 300, 48],
		["no further than halfway to a box ahead", 40, 80, 40],
	])("runs an end's stub %s, tied or free", (_, length, gap, stubLength) => {
		const node = box("a", 0, 0);
		const listFor = (tie?: LayoutEndTie) =>
			listEndCandidates(
				node,
				box("elsewhere", 1000, 1000),
				[node, box("b", 100 + gap, 0)].map(({ id, bounds }, index) => ({
					index,
					rect: bounds,
					box: convertRectToBoundingBox(bounds),
					ownerId: id,
					isLabel: false,
				})),
				new Set(),
				[],
				new Set(),
				{
					tie,
					...(length === undefined
						? {}
						: { arrowhead: { length, halfWidth: 9 } }),
				},
			);
		const tied = listFor(columnTie(0.2));

		expect(tied.map(({ side, t }) => [side, t])).toEqual([
			["right", 0.2],
			["left", 0.2],
		]);
		expect(tied[0].tip).toEqual({ x: 100 + stubLength, y: 20 });
		expect(listFor().find(({ side }) => side === "right")?.tip).toEqual({
			x: 100 + stubLength,
			y: 50,
		});
	});

	it("bends past its own arrowhead, where the box ahead leaves the room", () => {
		const bendIn = (gap: number): number =>
			route(
				[box("a", 0, 0), box("b", 100 + gap, 0)],
				[
					edge("e", "a", "b", {
						sourceTie: columnTie(0.2),
						sourceArrowhead: ARROWHEAD,
						targetTie: columnTie(0.7),
					}),
				],
			).e[1][0];

		expect(bendIn(80)).toBe(148);
		expect(bendIn(60)).toBe(130);
	});

	it("turns off past its own arrowhead even where the lane to take lies nearer the box", () => {
		// The outer edge has the lane at the arrowheads' ends, so the inner one takes the
		// margin's, 30 out: past its stub's tip, that is back across the stub.
		const arrowheads = {
			sourceArrowhead: ARROWHEAD,
			targetArrowhead: ARROWHEAD,
		};
		const { inner } = route(
			[box("a", 0, 0), box("b", 0, 200)],
			[
				edge("outer", "a", "b", {
					sourceTie: { left: 0.25 },
					targetTie: { left: 0.75 },
					...arrowheads,
				}),
				edge("inner", "a", "b", {
					sourceTie: { left: 0.5625 },
					targetTie: { left: 0.4375 },
					...arrowheads,
				}),
			],
		);

		expect(inner).toEqual([
			[0, 56.25],
			[-48, 56.25],
			[-48, 243.75],
			[0, 243.75],
		]);
	});

	it("lets edges tied to one place share the spot, and spreads what follows", () => {
		const { e, f } = route(
			[box("a", 0, 0), box("b", 400, -200), box("c", 400, 200)],
			["b", "c"].map((targetId, index) =>
				edge("ef"[index], "a", targetId, {
					sourceTie: columnTie(0.5),
					targetTie: columnTie(0.5),
				}),
			),
		);

		expect([e[0], f[0]]).toEqual([
			[100, 50],
			[100, 50],
		]);
		expect(Math.abs(e[1][0] - f[1][0])).toBe(16);
	});

	it.each([
		["first", ["down", "across"]],
		["after it", ["across", "down"]],
	] as const)(
		"goes straight across between two level places though another edge out of one, drawn %s, runs along",
		(_, order) => {
			const edges = {
				across: edge("across", "a", "b", {
					sourceTie: columnTie(0.5),
					targetTie: columnTie(0.5),
					sourceArrowhead: ARROWHEAD,
					targetArrowhead: ARROWHEAD,
				}),
				// Past its arrowhead and out beside c's: 208, where both edges are still on y 50.
				down: edge("down", "a", "c", {
					sourceTie: { right: 0.5 },
					targetTie: { right: 0.5 },
					sourceArrowhead: ARROWHEAD,
					targetArrowhead: ARROWHEAD,
				}),
			};

			expect(
				route(
					[box("a", 0, 0), box("b", 400, 0), box("c", 60, 300)],
					order.map((id) => edges[id]),
				),
			).toEqual({
				across: [
					[100, 50],
					[400, 50],
				],
				down: [
					[100, 50],
					[208, 50],
					[208, 350],
					[160, 350],
				],
			});
		},
	);

	it.each([
		["both tied to one place there", columnTie(0.5), columnTie(0.5)],
		["the second one free there", columnTie(0.5), undefined],
		["the first one free there", undefined, columnTie(0.5)],
		["both free there", undefined, undefined],
	])(
		"never lays two edges out of one place to one box on one another, %s",
		(_, ofFirst, ofSecond) => {
			const { e, f } = route(
				[box("a", 0, 0), box("b", 200, 0)],
				[ofFirst, ofSecond].map((targetTie, index) =>
					edge("ef"[index], "a", "b", {
						sourceTie: columnTie(0.5),
						targetTie,
					}),
				),
			);

			// The free end gives way to the tied one, whichever edge comes first.
			const isFirstMoved = ofFirst === undefined && ofSecond !== undefined;
			const [straight, other] = isFirstMoved ? [f, e] : [e, f];
			expect(straight).toEqual([
				[100, 50],
				[200, 50],
			]);
			expect(other).toEqual(
				ofFirst !== undefined && ofSecond !== undefined
					? [
							[0, 50],
							[-30, 50],
							[-30, -30],
							[330, -30],
							[330, 50],
							[300, 50],
						]
					: [
							[100, 50],
							[142, 50],
							[142, 30],
							[200, 30],
						],
			);
		},
	);

	it("bends twice more rather than run along another tied end's run", () => {
		// Both leave toward each other at y 50: e up through the gap the first wall leaves right
		// of x 260, f down through the one the second leaves left of it.
		const { e, f } = route(
			[
				box("a", 0, 0),
				box("b", 400, 0),
				box("c", 500, -300),
				box("d", -100, 300),
			],
			[
				edge("e", "a", "c", {
					sourceTie: { right: 0.5 },
					targetTie: { left: 0.5 },
				}),
				edge("f", "b", "d", {
					sourceTie: { left: 0.5 },
					targetTie: { right: 0.5 },
				}),
			],
			{
				obstacles: [
					{ x: -300, y: -60, width: 560, height: 20 },
					{ x: 260, y: 140, width: 440, height: 20 },
				],
			},
		);

		expect(e).toEqual([
			[100, 50],
			[282, 50],
			[282, -250],
			[500, -250],
		]);
		expect(f).toEqual([
			[400, 50],
			[298, 50],
			[298, 110],
			[230, 110],
			[230, 350],
			[0, 350],
		]);
	});

	it("sets two runs between two boxes the way round that keeps their stubs off each other", () => {
		const { e, f } = route(
			[box("a", 0, 0), box("b", 320, 0)],
			[
				edge("e", "b", "a", {
					sourceTie: columnTie(0.3),
					targetTie: columnTie(0.7),
				}),
				edge("f", "a", "b", { targetTie: columnTie(0.7) }),
			],
		);

		// The other way round, e comes into y 70 right of where f leaves it.
		expect(e).toEqual([
			[320, 30],
			[282, 30],
			[282, 70],
			[100, 70],
		]);
		expect(f).toEqual([
			[100, 50],
			[298, 50],
			[298, 70],
			[320, 70],
		]);
	});

	it("spreads the free ends of edges tied at their other one", () => {
		const { e, f } = route(
			[box("a", 0, 0), box("b", 0, 150), box("c", 400, 75)],
			["a", "b"].map((sourceId, index) =>
				edge("ef"[index], sourceId, "c", {
					sourceTie: columnTie(0.5),
					sourceArrowhead: ARROWHEAD,
					targetArrowhead: ARROWHEAD,
				}),
			),
		);

		expect([e.at(-1), f.at(-1)]).toEqual([
			[400, 115],
			[400, 135],
		]);
	});

	it("leaves an edge with no way to its place unrouted, and routes the others", () => {
		const { edges, unroutedEdgeIds } = routeEdgesAroundNodes(
			[box("a", 0, 0), box("w", 100, 0, 40), box("b", 300, 0)],
			[
				edge("walled", "a", "b", { sourceTie: { right: 0.5 } }),
				edge("open", "a", "b", { sourceTie: columnTie(0.5) }),
			],
		);

		expect(edges.map(({ id }) => id)).toEqual(["open"]);
		expect(unroutedEdgeIds).toEqual(["walled"]);
	});

	it("refuses a tie with no side, naming the edge", () => {
		expect(() =>
			routeEdgesAroundNodes(
				[box("a", 0, 0), box("b", 300, 0)],
				[edge("e", "a", "b", { targetTie: {} })],
			),
		).toThrow(/edge e/);
	});

	describe("the arrowheads", () => {
		/** Walled in on the left, a has to be passed on its right, from c above to d below. */
		const nodes = [
			box("a", 0, 0),
			box("wall", -200, 0, 190),
			box("b", 400, 0),
			box("c", 0, -300),
			box("d", 0, 300),
		];
		const past = edge("past", "c", "d");
		/** Where the edge past a runs down beside it. */
		const columnPast = (
			edges: readonly RoutableEdge[],
			options?: EdgeRoutingOptions,
		): number => route(nodes, [past, ...edges], options).past[1][0];

		it.each([
			["a source end", "a", "b", "source", "target"],
			["a target end", "b", "a", "target", "source"],
		] as const)(
			"moves another edge that has to cross %s's line past its arrowhead, the end tied or free",
			(_, sourceId, targetId, endAtA, endAtB) => {
				const crossed = (
					tie: LayoutEndTie | undefined,
					arrowhead?: LayoutArrowhead,
				): RoutableEdge =>
					edge("crossed", sourceId, targetId, {
						[`${endAtA}Tie`]: tie,
						[`${endAtA}Arrowhead`]: arrowhead,
						[`${endAtB}Tie`]: columnTie(0.5),
					});

				for (const tie of [columnTie(0.5), undefined]) {
					expect(columnPast([crossed(tie)])).toBe(130);
					expect(columnPast([crossed(tie, ARROWHEAD)])).toBe(148);
				}
			},
		);

		it("keeps off those of a self loop, which it leaves unrouted", () => {
			const loop = (arrowhead?: LayoutArrowhead): RoutableEdge =>
				edge("loop", "a", "a", {
					sourceTie: { right: 0.2 },
					targetTie: { right: 0.5 },
					targetArrowhead: arrowhead,
				});

			expect(columnPast([loop()])).toBe(130);
			expect(columnPast([loop(ARROWHEAD)])).toBeGreaterThanOrEqual(148);
			const drawnPaths: DrawnPath[] = [];
			expect(
				routeEdgesAroundNodes(nodes, [loop(ARROWHEAD), past], { drawnPaths })
					.unroutedEdgeIds,
			).toEqual(["loop"]);
			expect(drawnPaths).toEqual([]);
		});

		it("keeps a label off its own", () => {
			const positionOf = (
				end: "source" | "target",
				length: number,
			): number | undefined =>
				routeEdgesAroundNodes(
					[box("a", 0, 0), box("b", 300, 0)],
					[
						{
							...edge("e", "a", "b", {
								[`${end}Tie`]: columnTie(0.5),
								[`${end}Arrowhead`]: { length, halfWidth: 9 },
							}),
							label: { width: 40, height: 20 },
						},
					],
				).edges[0].labelPosition;

			expect(positionOf("source", 40)).toBe(0.5);
			// Its box's near edge 8px past the arrowhead's end: 90 + 8 + 20 of 200.
			expect(positionOf("source", 90)).toBeCloseTo(0.59, 9);
			expect(positionOf("target", 90)).toBeCloseTo(0.41, 9);
		});

		it("moves an edge past those of a drawn path likewise", () => {
			const across = (arrowhead?: LayoutArrowhead): EdgeRoutingOptions => ({
				drawnPaths: [
					drawnPath(
						[
							[100, 50],
							[500, 50],
						],
						{ sourceArrowhead: arrowhead },
					),
				],
			});
			const back = (arrowhead?: LayoutArrowhead): EdgeRoutingOptions => ({
				drawnPaths: [
					drawnPath(
						[
							[500, 50],
							[100, 50],
						],
						{ targetArrowhead: arrowhead },
					),
				],
			});

			expect(columnPast([], across())).toBe(130);
			expect(columnPast([], across(ARROWHEAD))).toBe(148);
			expect(columnPast([], back())).toBe(130);
			expect(columnPast([], back(ARROWHEAD))).toBe(148);
		});
	});

	describe("paths already drawn", () => {
		const row = [box("a", 0, 0), box("between", 200, 0), box("b", 400, 0)];

		it.each([
			[
				"crossing it",
				[
					[250, -200],
					[250, 0],
				],
			],
			[
				"running along it",
				[
					[150, -30],
					[350, -30],
				],
			],
		] as const)("goes the other way round rather than %s", (_, points) => {
			const { e: alone } = route(row, [edge("e", "a", "b")]);
			const { e } = route(row, [edge("e", "a", "b")], {
				drawnPaths: [drawnPath(points)],
			});

			expect(alone[1]).toEqual([50, -30]);
			expect(e[1]).toEqual([50, 130]);
		});

		describe("lying on the straight way between two level places", () => {
			const routeAcross = (
				drawn: readonly (readonly [number, number])[],
				ends?: Partial<RoutableEdge>,
			): [number, number][] =>
				route([box("a", 0, 0), box("b", 400, 0)], [edge("e", "a", "b", ends)], {
					drawnPaths: [drawnPath(drawn)],
				}).e;
			const tied = { sourceTie: columnTie(0.5), targetTie: columnTie(0.5) };

			it("is gone round by an edge tied to them, which cannot be spread off it", () => {
				const drawn = [
					[200, 50],
					[300, 50],
				] as const;

				expect(routeAcross(drawn, tied)).toEqual([
					[100, 50],
					[130, 50],
					[130, 0],
					[370, 0],
					[370, 50],
					[400, 50],
				]);
				expect(routeAcross(drawn)).toEqual([
					[100, 34],
					[400, 34],
				]);
			});

			it.each([
				[
					"out of the first",
					[
						[100, 50],
						[200, 50],
						[200, -300],
					],
				],
				[
					"into the first",
					[
						[200, -300],
						[200, 50],
						[100, 50],
					],
				],
				[
					"into the second",
					[
						[300, -300],
						[300, 50],
						[400, 50],
					],
				],
			] as const)("is run along where it goes %s itself", (_, drawn) => {
				expect(routeAcross(drawn, tied)).toEqual([
					[100, 50],
					[400, 50],
				]);
			});
		});

		it("spreads a run off one it has to run along, and leaves the path given alone", () => {
			// Down the middle of the 60px the walls leave, the only way.
			const points = [
				[130, -300],
				[130, 700],
			] as const;
			const drawn = drawnPath(points);
			const { e } = route(
				[box("a", 0, 0, 60, 40), box("b", 0, 400, 60, 40)],
				[edge("e", "a", "b")],
				{
					obstacles: [
						{ x: -400, y: 180, width: 500, height: 40 },
						{ x: 160, y: 180, width: 400, height: 40 },
					],
					drawnPaths: [drawn],
				},
			);

			expect(e).toEqual([
				[30, 40],
				[30, 150],
				[114, 150],
				[114, 250],
				[30, 250],
				[30, 400],
			]);
			expect(drawn).toEqual(drawnPath(points));
		});

		it("sets a label off one", () => {
			const labelled: RoutableEdge = {
				...edge("e", "a", "b"),
				label: { width: 40, height: 20 },
			};
			const { edges } = routeEdgesAroundNodes(
				[box("a", 0, 0), box("b", 300, 0)],
				[labelled],
				{
					drawnPaths: [
						drawnPath([
							[200, -300],
							[200, 500],
						]),
					],
				},
			);

			// Its box's right edge clears x 200: centred on 178.
			expect(edges[0].labelPosition).toBeCloseTo(0.39, 9);
		});

		it.each([
			["of one point", [[0, -50]], /drawn path 1.*two points/],
			[
				"with a point nowhere",
				[
					[0, -50],
					[NaN, -50],
				],
				/drawn path 1.*finite/,
			],
			[
				"askew",
				[
					[0, -50],
					[40, -90],
				],
				/drawn path 1.*askew/,
			],
		] as const)("refuses one %s, telling which", (_, points, message) => {
			const sound = drawnPath([
				[0, -50],
				[40, -50],
				[40, -50],
				[40, -90],
			]);
			const routeBeside = (...drawnPaths: DrawnPath[]) =>
				routeEdgesAroundNodes(row, [edge("e", "a", "b")], { drawnPaths });

			expect(() => routeBeside(sound, drawnPath(points))).toThrow(message);
			expect(() => routeBeside(sound)).not.toThrow();
		});

		it("refuses an arrowhead of one that has no size, telling which path's", () => {
			const points = [
				[0, -50],
				[40, -50],
			] as const;

			expect(() =>
				routeEdgesAroundNodes(row, [edge("e", "a", "b")], {
					drawnPaths: [
						drawnPath(points, { targetArrowhead: ARROWHEAD }),
						drawnPath(points, {
							targetArrowhead: { length: NaN, halfWidth: 9 },
						}),
					],
				}),
			).toThrow(/drawn path 1/);
		});

		it("takes ones far beyond every box, the routes near the boxes as without", () => {
			const nodes = [box("a", 0, 0), box("b", 300, 200)];
			const alone = routeEdgesAroundNodes(nodes, [edge("e", "a", "b")]);

			expect(
				routeEdgesAroundNodes(nodes, [edge("e", "a", "b")], {
					drawnPaths: [
						drawnPath([
							[-5000, -5000],
							[5000, -5000],
							[5000, 9000],
						]),
					],
				}),
			).toEqual(alone);
		});
	});
});
