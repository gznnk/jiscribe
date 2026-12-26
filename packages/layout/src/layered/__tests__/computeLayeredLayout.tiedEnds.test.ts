import { doRectsOverlap, type Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { ARROWHEAD, type Schema, schemaOf } from "./support/schemaOf";
import { createPick } from "../../shared/__tests__/support/createPick";
import { calcAnchorPoint } from "../../shared/calcAnchorPoint";
import type { LayoutDirection } from "../../shared/LayoutDirection";
import type { LayoutArrowhead, LayoutEndTie } from "../../shared/types";
import { computeLayeredLayout } from "../computeLayeredLayout";
import type {
	LaidOutEdge,
	LayeredLayoutOptions,
	LayoutGraphContainer,
	LayoutGraphEdge,
} from "../types";

type Path = [number, number][];

/** The schema with `changes` made to one of its edges. */
const withEdge = (
	{ nodes, edges }: Schema,
	id: string,
	changes: Partial<LayoutGraphEdge>,
): Schema => ({
	nodes,
	edges: edges.map((edge) => (edge.id === id ? { ...edge, ...changes } : edge)),
});

/** Every box's top-left and every edge's path, both ends included, by id. */
const layOut = (
	{ nodes, edges }: Schema,
	options: LayeredLayoutOptions = {},
	containers: readonly LayoutGraphContainer[] = [],
) => {
	const result = computeLayeredLayout(nodes, edges, options, containers);
	const boundsById = new Map(
		result.nodes.map(({ id, bounds }) => [id, bounds]),
	);
	const edgeById = new Map(edges.map((edge) => [edge.id, edge]));
	const toPair = ({ x, y }: { x: number; y: number }): [number, number] => [
		Number(x.toFixed(6)),
		Number(y.toFixed(6)),
	];
	const corners = Object.fromEntries(
		result.nodes.map(({ id, bounds }) => [id, toPair(bounds)]),
	);
	return {
		...result,
		// Free of a float's noise as the paths are, to be compared with them.
		nodes: result.nodes.map(({ id, bounds }) => {
			const [x, y] = corners[id];
			return { id, bounds: { ...bounds, x, y } };
		}),
		corners,
		paths: Object.fromEntries(
			result.edges.map(({ id, source, target, points }): [string, Path] => {
				const { sourceId, targetId } = edgeById.get(id) as LayoutGraphEdge;
				return [
					id,
					[
						calcAnchorPoint(boundsById.get(sourceId) as Rect, source),
						...points,
						calcAnchorPoint(boundsById.get(targetId) as Rect, target),
					].map(toPair),
				];
			}),
		),
	};
};

const DIRECTIONS: readonly LayoutDirection[] = ["LR", "RL", "TB", "BT"];

/** The rect between two corners of a path, of no width or no height. */
const toPieceRect = (
	[fromX, fromY]: Path[number],
	[toX, toY]: Path[number],
): Rect => ({
	x: Math.min(fromX, toX),
	y: Math.min(fromY, toY),
	width: Math.abs(toX - fromX),
	height: Math.abs(toY - fromY),
});

/** What the arrowhead at the start of a path covers. */
const calcArrowheadRect = (
	[tip, next]: Path,
	{ length, halfWidth }: LayoutArrowhead,
): Rect => {
	const reach = ([x, y]: Path[number]): Path[number] => [
		x + Math.sign(next[0] - tip[0]) * length,
		y + Math.sign(next[1] - tip[1]) * length,
	];
	const { x, y, width, height } = toPieceRect(tip, reach(tip));
	return width === 0
		? { x: x - halfWidth, y, width: 2 * halfWidth, height }
		: { x, y: y - halfWidth, width, height: 2 * halfWidth };
};

/**
 * What is wrong with how the edges are drawn: one with no route that is no self loop, an
 * end off its tie, a piece askew or of no length, one through a box, and one over an
 * arrowhead but for the piece out of the spot that is drawn at.
 *
 * @param isOthersHeeded - Whether an arrowhead another edge runs over counts too, not
 *   just one its own edge does
 */
const listFaults = (
	{ edges }: Schema,
	laidOut: ReturnType<typeof layOut>,
	isOthersHeeded: boolean,
): string[] => {
	const faults: string[] = [];
	const routed = new Map(laidOut.edges.map((edge) => [edge.id, edge]));
	const arrowheads: { edgeId: string; tip: Path[number]; rect: Rect }[] = [];
	for (const edge of edges) {
		const path = laidOut.paths[edge.id];
		if (path === undefined) {
			if (edge.sourceId !== edge.targetId) {
				faults.push(`${edge.id} has no route`);
			}
			continue;
		}
		const { source, target } = routed.get(edge.id) as LaidOutEdge;
		for (const [{ side, t }, tie, arrowhead, fromEnd] of [
			[source, edge.sourceTie, edge.sourceArrowhead, path],
			[target, edge.targetTie, edge.targetArrowhead, [...path].reverse()],
		] as const) {
			if (tie !== undefined && tie[side] !== t) {
				faults.push(`${edge.id} is off its tie at ${fromEnd[0]}`);
			}
			if (arrowhead !== undefined) {
				arrowheads.push({
					edgeId: edge.id,
					tip: fromEnd[0],
					rect: calcArrowheadRect(fromEnd, arrowhead),
				});
			}
		}
	}
	for (const [edgeId, path] of Object.entries(laidOut.paths)) {
		const last = path.length - 1;
		for (let index = 1; index <= last; index += 1) {
			const piece = toPieceRect(path[index - 1], path[index]);
			if ((piece.width === 0) === (piece.height === 0)) {
				faults.push(`${edgeId} is askew or of no length at ${index}`);
			}
			for (const { id, bounds } of laidOut.nodes) {
				if (doRectsOverlap(piece, bounds)) {
					faults.push(`${edgeId} runs through ${id}`);
				}
			}
			const tips = [
				...(index === 1 ? [path[0]] : []),
				...(index === last ? [path[last]] : []),
			];
			for (const { edgeId: ownerId, tip, rect } of arrowheads) {
				const isOutOfTip = tips.some(([x, y]) => x === tip[0] && y === tip[1]);
				if (
					(ownerId === edgeId || isOthersHeeded) &&
					!isOutOfTip &&
					doRectsOverlap(piece, rect)
				) {
					faults.push(`${edgeId} runs over ${ownerId}'s arrowhead at ${tip}`);
				}
			}
		}
	}
	return faults;
};

describe("computeLayeredLayout with tied ends", () => {
	describe("that face each other along the ranks", () => {
		it.each([
			[
				"LR",
				{ a: [0, 0], b: [250, 0] },
				[
					[160, 90.5],
					[205, 90.5],
					[205, 40.5],
					[250, 40.5],
				],
			],
			[
				"RL",
				{ a: [250, 0], b: [0, 0] },
				[
					[250, 90.5],
					[205, 90.5],
					[205, 40.5],
					[160, 40.5],
				],
			],
		] as const)(
			"meets both rows in %s, the gap widened for the bend to clear both arrowheads",
			(direction, corners, path) => {
				const laidOut = layOut(schemaOf("a4 b3", "a2>b0"), { direction });

				expect(laidOut.corners).toEqual(corners);
				expect(laidOut.paths).toEqual({ "a2>b0": path });
			},
		);

		it("keeps the gap for two with no arrowhead, and for one line straight across", () => {
			const bare: LayoutArrowhead = { length: 0, halfWidth: 0 };

			for (const schema of [
				schemaOf("a4 b3", "a2>b0", bare),
				schemaOf("a4 b3", "a2>b"),
			]) {
				expect(layOut(schema, { direction: "LR" }).corners.b[0]).toBe(240);
			}
		});

		it("puts a free end level with the tied one it is joined to", () => {
			expect(
				layOut(schemaOf("a4 b3", "a2>b"), { direction: "LR" }).paths,
			).toEqual({
				"a2>b": [
					[160, 90.5],
					[240, 90.5],
				],
			});
		});

		it("ends every edge tied to one row on its one spot", () => {
			const { paths } = layOut(schemaOf("a4 b3 c3", "b1>a0 c1>a0"), {
				direction: "LR",
			});

			expect(paths["b1>a0"].at(-1)).toEqual([266, 119.5]);
			expect(paths["c1>a0"].at(-1)).toEqual([266, 119.5]);
		});

		it.each([
			[
				"leave",
				"a3 b5",
				{
					"b0>a1": [
						[266, 40.5],
						[221, 40.5],
						[221, 65.5],
						[160, 65.5],
					],
					"a0>b2": [
						[160, 40.5],
						[205, 40.5],
						[205, 90.5],
						[266, 90.5],
					],
				},
			],
			[
				"come to",
				"a5 b3",
				{
					"a4>b1": [
						[160, 140.5],
						[221, 140.5],
						[221, 65.5],
						[266, 65.5],
					],
					"b2>a1": [
						[266, 90.5],
						[205, 90.5],
						[205, 65.5],
						[160, 65.5],
					],
				},
			],
		] as const)(
			"bends two edges that %s two level rows each on its own side, neither running over the other's row",
			(_, tables, paths) => {
				const schema = schemaOf(tables, Object.keys(paths).join(" "));

				expect(layOut(schema, { direction: "LR" }).paths).toEqual(paths);
			},
		);

		it("sets a label off its own arrowhead", () => {
			const { edges } = layOut(
				withEdge(schemaOf("a2 b3", "a0>b1"), "a0>b1", {
					label: { width: 60, height: 20 },
				}),
				{ direction: "LR" },
			);

			// Of 165px in all, on the 33 between the arrowhead's end and the bend at 70.
			expect(edges[0].labelPosition).toBeCloseTo((37 + 33 / 2) / 165, 9);
			expect(edges[0].labelOffset).toBe(16);
		});

		it("gives way to the ends of a self loop, and to their arrowheads", () => {
			const pathPast = (loopSide: "left" | "right"): Path => {
				const schema = schemaOf("a5 b4", "b0>b1 a>b");
				const [loop] = schema.edges;
				return layOut(
					withEdge(schema, "b0>b1", {
						sourceTie: { [loopSide]: loop.sourceTie?.[loopSide] },
						targetTie: { [loopSide]: loop.targetTie?.[loopSide] },
					}),
					{ direction: "LR" },
				).paths["a>b"];
			};

			expect(pathPast("right")).toEqual([
				[160, 76.5],
				[240, 76.5],
			]);
			// 20 below the loop's lower end, turning 45 out of b.
			expect(pathPast("left")).toEqual([
				[160, 76.5],
				[195, 76.5],
				[195, 98],
				[240, 98],
			]);
		});
	});

	describe("that do not", () => {
		it.each([
			[
				"TB",
				"a2>b0",
				[
					[0, 90.5],
					[-45, 90.5],
					[-45, 248.5],
					[0, 248.5],
				],
			],
			[
				"BT",
				"a2>b0",
				[
					[0, 273.5],
					[-45, 273.5],
					[-45, 40.5],
					[0, 40.5],
				],
			],
			// The free end at the middle of the side the other leaves on.
			[
				"TB",
				"a2>b",
				[
					[0, 90.5],
					[-45, 90.5],
					[-45, 259.5],
					[0, 259.5],
				],
			],
		] as const)(
			"goes round the boxes in %s for %s, past the arrowheads",
			(direction, link, path) => {
				expect(layOut(schemaOf("a4 b3", link), { direction }).paths).toEqual({
					[link]: path,
				});
			},
		);

		it.each([
			["anchorRanges", { min: 0.8, max: 1 }, 0.9],
			["anchorBodyRanges", { min: 0, max: 0.5 }, 0.25],
		] as const)(
			"sits a free end within the %s of its box",
			(name, range, t) => {
				const { nodes, edges } = schemaOf("a4 b3", "a2>b");
				const { paths } = layOut({
					nodes: nodes.map((node) =>
						node.id === "b"
							? { ...node, [name]: { left: range, right: range } }
							: node,
					),
					edges,
				});

				expect(paths["a2>b"].at(-1)).toEqual([0, 208 + t * 103]);
			},
		);

		it("takes one row at whichever of its sides the way is better from", () => {
			const { corners, paths } = layOut(schemaOf("a4 b3 c3", "b1>a0 c1>a0"));

			expect(corners).toEqual({ a: [125, 183], b: [250, 0], c: [0, 0] });
			expect(paths["b1>a0"].at(-1)).toEqual([285, 223.5]);
			expect(paths["c1>a0"].at(-1)).toEqual([125, 223.5]);
		});

		it("answers an edge no way is found for in unroutedEdgeIds, in the order given", () => {
			// Down out of a and into b's left side, with no room between the two.
			const schema: Schema = {
				nodes: schemaOf("a2 b2 c2", "a>b").nodes,
				edges: [
					{ id: "loop", sourceId: "c", targetId: "c" },
					{
						id: "shut",
						sourceId: "a",
						targetId: "b",
						sourceTie: { bottom: 0.5 },
						targetTie: { left: 0.5 },
					},
					{ id: "free", sourceId: "b", targetId: "c" },
				],
			};
			const { edges, unroutedEdgeIds } = computeLayeredLayout(
				schema.nodes,
				schema.edges,
				{ rankSpacing: 0 },
			);

			expect(edges.map(({ id }) => id)).toEqual(["free"]);
			expect(unroutedEdgeIds).toEqual(["loop", "shut"]);
		});

		it("answers the routed edges in the order given, whichever way each went", () => {
			const { edges } = layOut(schemaOf("a4 b3 c3", "a2>b0 a>c b1>c1 b>c"));

			expect(edges.map(({ id }) => id)).toEqual([
				"a2>b0",
				"a>c",
				"b1>c1",
				"b>c",
			]);
		});

		describe("around what is drawn already", () => {
			it("keeps off an edge between the ranks", () => {
				// Round the left, "b3>c0" would run into "c>a".
				expect(
					layOut(schemaOf("a2 b5 c2", "a>b c>a b3>c0")).paths["b3>c0"],
				).toEqual([
					[210.625, 273.5],
					[255.625, 273.5],
					[255.625, 431.5],
					[210.625, 431.5],
				]);
			});

			it.each([
				["TB", "c>e", "d0>e0", { sourceArrowhead: ARROWHEAD }],
				["BT", "e>c", "e0>d0", { targetArrowhead: ARROWHEAD }],
			] as const)(
				"keeps off an arrowhead of one in %s, drawn for %s",
				(direction, drawnId, id, arrowhead) => {
					const schema = withEdge(
						withEdge(
							schemaOf("d2 c2 e2", `${drawnId} ${id}`),
							drawnId,
							arrowhead,
						),
						id,
						{ sourceTie: { right: 0.5 }, targetTie: { right: 0.5 } },
					);
					const { corners, paths } = layOut(schema, { direction });
					const [, , [, runY]] = paths[id];

					// It crosses the other's line below c.
					expect(paths[drawnId]).toContainEqual([325, 78]);
					expect(corners.e[1]).toBe(158);
					expect(runY).toBeGreaterThanOrEqual(78 + 45);
				},
			);

			it("goes on beside one left askew between ranks that touch at a container's border", () => {
				const { nodes, edges } = schemaOf("a3 b4 c5", "a>b a2>c3");
				const { paths } = layOut(
					{
						nodes: nodes.map((node) =>
							node.id === "c" ? { ...node, parentId: "frame" } : node,
						),
						edges,
					},
					{ rankSpacing: 0 },
					[{ id: "frame" }],
				);

				expect(paths).toEqual({
					"a>b": [
						[267.5, 103],
						[400, 115.5],
					],
					"a2>c3": [
						[187.5, 90.5],
						[-50, 90.5],
						[-50, 218.5],
						[55, 218.5],
					],
				});
			});

			it("keeps off the label of one", () => {
				// e is as tall as the loose a, which so stays in the first rank.
				const schema = schemaOf("a5 b3 c2 d2 e5 f2", "c>b c1>d1 e>f");
				const turnOf = ({ nodes, edges }: Schema): number =>
					layOut({ nodes, edges }).paths["c1>d1"][3][0];

				// The label's box starts at x 356.
				expect(
					turnOf(withEdge(schema, "c>b", { label: { width: 60, height: 20 } })),
				).toBe(341);
				expect(turnOf(schema)).toBe(328);
			});

			it("goes round a caption, not between the box and it", () => {
				const { nodes, edges } = schemaOf("a4 b4", "a3>b3 b3>a0 b3>a1 a1>b2");
				const { paths } = layOut({
					nodes: nodes.map((node) => ({
						...node,
						visualMargin: { bottom: 30 },
					})),
					edges,
				});

				expect(paths["a1>b2"]).toEqual([
					[160, 65.5],
					[205, 65.5],
					[205, 358.5],
					[160, 358.5],
				]);
			});
		});

		it("is given way to by the free ends of its side, told which side that is", () => {
			const schema = schemaOf("a2 b2 c2", "a>b a1>c1");
			const startOf = (sourceTie: LayoutEndTie): Path[number] =>
				layOut(
					withEdge(schema, "a1>c1", { sourceTie, targetTie: { left: 0.5 } }),
				).paths["a>b"][0];

			// a stands at x 118.75.
			expect(startOf({ bottom: 0.5 })).toEqual([178.75, 78]);
			expect(startOf({ bottom: 0.5, top: 0.5 })).toEqual([198.75, 78]);
		});

		it("keeps a gap between two ranks as it is for an arrowhead beside one", () => {
			const { nodes, edges } = schemaOf("a2 b2 c2 d2", "a>c b>c");
			const long: LayoutArrowhead = { length: 100, halfWidth: 9 };
			// Out of c's right side 31 below its top, where a>c passes above.
			const loop: LayoutGraphEdge = {
				id: "loop",
				sourceId: "c",
				targetId: "c",
				sourceTie: { right: 0.4 },
				targetTie: { right: 0.7 },
				sourceArrowhead: long,
				targetArrowhead: long,
			};
			const { corners, paths } = layOut({ nodes, edges: [...edges, loop] });

			expect(corners.c[1]).toBe(158);
			expect(paths["a>c"][1][1]).toBe(118);
		});

		it.each([
			["runs outside a container's frame", { titleHeight: 0 }, 40, -50],
			["stays inside rather than cross a title", { titleHeight: 28 }, 68, -30],
			[
				"crosses the edge of a container nothing is drawn around",
				{ isShape: false, titleHeight: 0 },
				40,
				10,
			],
		])("%s", (_, container, top, runX) => {
			const { nodes, edges } = schemaOf("a2 b3", "a0>b0");
			const { corners, paths } = layOut(
				{
					nodes: nodes.map((node) =>
						node.id === "a" ? { ...node, parentId: "box" } : node,
					),
					edges,
				},
				{},
				[{ id: "box", ...container }],
			);

			expect(corners.a).toEqual([55, top]);
			expect(paths["a0>b0"].map(([x]) => x)).toEqual([55, runX, runX, 55]);
		});

		describe("the room beside a box in its rank", () => {
			it("holds an arrowhead and the bend past it from the start", () => {
				// 80 and the 5 the arrowhead takes over its half.
				expect(layOut(schemaOf("a2 b2 c5", "a1>c2")).corners).toEqual({
					a: [0, 0],
					b: [245, 0],
					c: [0, 158],
				});
			});

			it("grows until the edges between two boxes stand a lane apart", () => {
				const schema = schemaOf("a4 b4 c3 d5", "b0>c2 d0>a1 d3>c2");
				const { corners, paths } = layOut(schema);

				// Two lanes between c and a: 45 past either box and 16 between them.
				expect(corners).toEqual({
					a: [266, 233],
					b: [266, 0],
					c: [0, 233],
					d: [0, 0],
				});
				expect(paths["b0>c2"][1][0]).toBe(221);
				expect(paths["d0>a1"][1][0]).toBe(205);
			});

			it("is looked at once more where making it moved the boxes", () => {
				// After one round: b and c at 263.
				expect(
					layOut(schemaOf("a4 b2 c5 d3", "b1>c0 a1>c3 a1>d0")).corners,
				).toEqual({
					a: [0, 0],
					b: [264.5, 0],
					c: [264.5, 208],
					d: [0, 208],
				});
			});

			it("is no part of the box for the routes and the caption", () => {
				const { nodes, edges } = schemaOf("a5 b3", "a0>b2 b2>a0 b1>a4");
				const { paths } = layOut({
					nodes: nodes.map((node) => ({
						...node,
						visualMargin: { bottom: 30 },
					})),
					edges,
				});

				// Beside the caption, no wider than the box it hangs below.
				expect(paths["b2>a0"]).toEqual([
					[160, 383.5],
					[205, 383.5],
					[205, 40.5],
					[160, 40.5],
				]);
				expect(paths["b1>a4"]).toEqual([
					[0, 358.5],
					[-105, 358.5],
					[-105, 140.5],
					[0, 140.5],
				]);
			});
		});
	});

	it.each(DIRECTIONS)(
		"draws a shop's tables in %s from row to row, clear of the boxes and of every arrowhead",
		(direction) => {
			// users, addresses, orders, items, products, categories, payments, shipments
			const schema = schemaOf(
				"u5 a6 o6 i5 p5 c3 y4 s5",
				"a1>u0 o1>u0 o2>a0 i1>o0 i2>p0 p1>c0 c2>c0 y1>o0 s1>o0 s2>a0",
			);
			const laidOut = layOut(schema, { direction });

			expect(listFaults(schema, laidOut, true)).toEqual([]);
			expect(laidOut.unroutedEdgeIds).toEqual(["c2>c0"]);
		},
	);

	it.each(DIRECTIONS)(
		"draws any tables in %s from row to row, clear of the boxes and of their own arrowheads",
		(direction) => {
			for (let seed = 0; seed < 10; seed += 1) {
				const pick = createPick(seed);
				const rowCounts = Array.from(
					{ length: 4 + pick(6) },
					() => 1 + pick(7),
				);
				const nameOf = (index: number): string => "abcdefghi"[index];
				const links = new Set(
					Array.from({ length: rowCounts.length + pick(5) }, () => {
						const [source, target] = [0, 0].map(() => {
							const index = pick(rowCounts.length);
							// Every fifth end or so is free.
							return pick(5) === 0
								? nameOf(index)
								: `${nameOf(index)}${pick(rowCounts[index])}`;
						});
						return `${source}>${target}`;
					}),
				);
				const schema = schemaOf(
					rowCounts.map((count, index) => `${nameOf(index)}${count}`).join(" "),
					[...links].join(" "),
				);
				const laidOut = layOut(schema, { direction });

				expect({ seed, faults: listFaults(schema, laidOut, false) }).toEqual({
					seed,
					faults: [],
				});
			}
		},
	);

	it.each([
		["a tie with no side", { targetTie: {} }],
		["a tie outside its side", { sourceTie: { left: 1.2 } }],
		[
			"an arrowhead of no size",
			{ sourceArrowhead: { length: NaN, halfWidth: 9 } },
		],
	])("refuses %s, naming the edge, also on a self loop", (_, malformed) => {
		const nodes = schemaOf("a2 b2", "a>b").nodes;
		for (const targetId of ["a", "b"]) {
			expect(() =>
				computeLayeredLayout(nodes, [
					{ id: "odd", sourceId: "a", targetId, ...malformed },
				]),
			).toThrow(/edge odd/);
		}
	});
});
