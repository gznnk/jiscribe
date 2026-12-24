import type { Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createLayoutAxis } from "../../shared/LayoutAxis";
import { type EdgeToAnchor, chooseEdgeAnchors } from "../chooseEdgeAnchors";
import { createRowIndex } from "../RowIndex";

const axis = createLayoutAxis("LR");
// No node rows, so every edge reads as one between neighbouring ranks.
const rows = createRowIndex([], [], axis);

const at = (x: number, y: number, height = 64): Rect => ({
	x,
	y,
	width: 64,
	height,
});

const link = (
	id: string,
	[sourceId, sourceBounds]: readonly [string, Rect],
	[targetId, targetBounds]: readonly [string, Rect],
): EdgeToAnchor => ({
	edge: { id, sourceId, targetId },
	sourceBounds,
	targetBounds,
	points: [],
});

/** Where an end sits across the rank axis, in px. */
const columnOf = (bounds: Rect, t: number): number =>
	bounds.y + t * bounds.height;

describe("chooseEdgeAnchors", () => {
	// g's right and p's left are each shared with another edge; p sits 10px lower.
	const g = ["g", at(0, 0)] as const;
	const p = ["p", at(200, 10)] as const;
	const sql = ["sql", at(200, 150)] as const;

	it("runs an edge between two shared sides straight, on a column set by each end's rank", () => {
		const r = ["r", at(0, 140)] as const;
		const [gp, gs] = chooseEdgeAnchors(
			[link("gp", g, p), link("gs", g, sql), link("rp", r, p)],
			rows,
			axis,
		);

		// First of two on both sides: the mean of g's 1/3 and p's 1/3 in px.
		expect(columnOf(g[1], gp.source.t)).toBeCloseTo(
			(64 / 3 + 10 + 64 / 3) / 2,
			6,
		);
		expect(columnOf(p[1], gp.target.t)).toBeCloseTo(
			columnOf(g[1], gp.source.t),
			6,
		);
		// Far enough from gs's fanned end that nothing is pushed.
		expect(gs.source.t).toBe(0.9);
	});

	it("sets the column by each end's rank on the side's body", () => {
		// p's left body covers 0.25..1, so the first of two ends on it is evenly spaced
		// at half the side rather than a third.
		const r = ["r", at(0, 140)] as const;
		const pLeft = { left: { min: 0.25, max: 1 } };
		const [gp] = chooseEdgeAnchors(
			[
				{ ...link("gp", g, p), targetAnchorBodyRanges: pLeft },
				link("gs", g, sql),
				{ ...link("rp", r, p), targetAnchorBodyRanges: pLeft },
			],
			rows,
			axis,
		);

		expect(columnOf(g[1], gp.source.t)).toBeCloseTo((64 / 3 + 10 + 32) / 2, 6);
		expect(columnOf(p[1], gp.target.t)).toBeCloseTo(
			columnOf(g[1], gp.source.t),
			6,
		);
	});

	it("runs an edge between two shared sides straight within a side's usable stretch", () => {
		// p's left is usable from its middle down; by rank alone the column would land
		// a third of the way down p, above that stretch.
		const tallG = ["g", at(0, 0, 128)] as const;
		const tallP = ["p", at(200, 10, 100)] as const;
		const pLeft = { left: { min: 0.5, max: 1 } };
		const [gp, , rp] = chooseEdgeAnchors(
			[
				{ ...link("gp", tallG, tallP), targetAnchorRanges: pLeft },
				link("gs", tallG, ["sql", at(200, 300)]),
				{
					...link("rp", ["r", at(0, 140)], tallP),
					targetAnchorRanges: pLeft,
				},
			],
			rows,
			axis,
		);

		expect(gp.target.t).toBeGreaterThanOrEqual(0.5);
		expect(gp.target.t).toBeLessThanOrEqual(1);
		expect(columnOf(tallP[1], gp.target.t)).toBeCloseTo(
			columnOf(tallG[1], gp.source.t),
			6,
		);
		expect(rp.target.t).toBeGreaterThanOrEqual(0.5);
		expect(rp.target.t).toBeLessThanOrEqual(1);
	});

	it("keeps the fanned ends when the two sides share no straight column", () => {
		const below = ["below", at(200, 100)] as const;
		const above = ["above", at(200, -100)] as const;
		const r = ["r", at(0, 200)] as const;
		const [gb] = chooseEdgeAnchors(
			[link("gb", g, below), link("ga", g, above), link("rb", r, below)],
			rows,
			axis,
		);

		expect([gb.source.t, gb.target.t]).toEqual([0.9, 0.1]);
	});

	it("keeps the old ends when the column would come within an end spacing of a neighbour", () => {
		// u's edge is fanned to 0.1 on p's left, ahead of g's in heading order, 4px down
		// a p 40px tall; the column, at y 34, would come 10px from it.
		const shortP = ["p", at(200, 20, 40)] as const;
		const u = ["u", at(0, -100)] as const;
		const [gp] = chooseEdgeAnchors(
			[link("gp", g, shortP), link("gs", g, sql), link("up", u, shortP)],
			rows,
			axis,
		);

		// Straight toward p's centre on g's side, as before; on p's side the end is
		// only spread clear of u's.
		expect(gp.source.t).toBe(40 / 64);
		expect(gp.target.t).toBeCloseTo(0.1 + 20 / 40, 6);
	});

	it("stops the column at the end of the straight range when the mean falls past it", () => {
		// g's 2/3 and the tall p's 1/3 average to 108px, past g's straight range.
		const tall = ["tall", at(200, 40, 400)] as const;
		const above = ["above", at(200, -200)] as const;
		const r = ["r", at(0, 600)] as const;
		const [gt] = chooseEdgeAnchors(
			[link("gt", g, tall), link("ga", g, above), link("rt", r, tall)],
			rows,
			axis,
		);

		expect(gt.source.t).toBe(0.95);
		expect(columnOf(tall[1], gt.target.t)).toBeCloseTo(0.95 * 64, 6);
	});

	it("keeps the old ends when spreading a crowded side would move the column's end", () => {
		// d1..d3 crowd g's right below gp, so spreading would pull a column end up
		// off the column; gp keeps its old ends instead (p's side left at the centre).
		const g100 = ["g", at(0, 0, 100)] as const;
		const p100 = ["p", at(200, 0, 100)] as const;
		const q = ["q", at(0, -300, 100)] as const;
		const [gp] = chooseEdgeAnchors(
			[
				link("gp", g100, p100),
				link("qp", q, p100),
				link("gd1", g100, ["d1", at(200, 400, 100)]),
				link("gd2", g100, ["d2", at(200, 500, 100)]),
				link("gd3", g100, ["d3", at(200, 600, 100)]),
			],
			rows,
			axis,
		);

		expect(gp.target.t).toBe(0.5);
	});

	it("keeps an edge off a column when spreading would move an end already put on one", () => {
		// l2r0 is decided after l0r0 but ranks before it on r0's left; taking its column
		// would push l0r0's end there off l0r0's column.
		const l0 = ["l0", at(0, 231, 122)] as const;
		const l2 = ["l2", at(0, 200, 132)] as const;
		const l3 = ["l3", at(0, 253, 43)] as const;
		const r0 = ["r0", at(200, 239, 122)] as const;
		const r1 = ["r1", at(200, 293, 62)] as const;
		const r2 = ["r2", at(200, 4, 41)] as const;
		const [, l0r0] = chooseEdgeAnchors(
			[
				link("l2r2", l2, r2),
				link("l0r0", l0, r0),
				link("l0r1", l0, r1),
				link("l3r1", l3, r1),
				link("l2r0", l2, r0),
			],
			rows,
			axis,
		);

		expect(columnOf(l0[1], l0r0.source.t)).toBeCloseTo(296, 6);
		expect(columnOf(r0[1], l0r0.target.t)).toBeCloseTo(296, 6);
	});

	describe("along a main line", () => {
		// Two boxes level with each other, a main line's edge between them.
		const from = ["from", at(0, 0)] as const;
		const to = ["to", at(200, 0)] as const;
		const mainLineEdge = { ...link("main", from, to), isOnMainLine: true };

		it("meets both sides at their middle, the other ends giving way", () => {
			const [main, upper, lower, into] = chooseEdgeAnchors(
				[
					mainLineEdge,
					link("upper", from, ["u", at(200, -70)]),
					link("lower", from, ["l", at(200, 70)]),
					link("into", ["i", at(0, 40)], to),
				],
				rows,
				axis,
			);

			expect(main.source).toEqual({ side: "right", t: 0.5 });
			expect(main.target).toEqual({ side: "left", t: 0.5 });
			const leastRatio = 20 / 64;
			expect(upper.source.t).toBeLessThanOrEqual(0.5 - leastRatio);
			expect(lower.source.t).toBeGreaterThanOrEqual(0.5 + leastRatio);
			expect(into.target.t).toBeGreaterThanOrEqual(0.5 + leastRatio);
		});

		it("narrows the gaps beside it alike where a side has no room for them, off its corner", () => {
			const [main, ...others] = chooseEdgeAnchors(
				[
					mainLineEdge,
					link("first", from, ["f", at(200, 100)]),
					link("second", from, ["s", at(200, 200)]),
				],
				rows,
				axis,
			);

			expect(main.source.t).toBe(0.5);
			expect(others.map(({ source }) => source.t)).toEqual([
				expect.closeTo(0.7, 6),
				expect.closeTo(0.9, 6),
			]);
		});

		describe("on a side whose body begins a quarter of the way down", () => {
			const fromBody = {
				sourceAnchorBodyRanges: { right: { min: 0.25, max: 1 } },
			};
			const toBody = {
				targetAnchorBodyRanges: { left: { min: 0.25, max: 1 } },
			};
			// The mean of a third of the way down that body and, on the side of a box 36px
			// higher, two thirds down it.
			const columnBeside = (32 + (-36 + (64 * 2) / 3)) / 2;

			it("fans the ends leaving beside it over the body", () => {
				const [main, above] = chooseEdgeAnchors(
					[
						{ ...mainLineEdge, ...fromBody },
						{ ...link("above", from, ["a", at(200, -100)]), ...fromBody },
					],
					rows,
					axis,
				);

				expect(main.source.t).toBe(0.5);
				expect(above.source.t).toBeCloseTo(0.25 + 0.75 * 0.1, 6);
			});

			it("fans the ends entering beside it over the body", () => {
				const [main, above] = chooseEdgeAnchors(
					[
						{ ...mainLineEdge, ...toBody },
						{ ...link("above", ["a", at(0, -100)], to), ...toBody },
					],
					rows,
					axis,
				);

				expect(main.target.t).toBe(0.5);
				expect(above.target.t).toBeCloseTo(0.25 + 0.75 * 0.1, 6);
			});

			it("runs an edge leaving beside it straight just past the end of that fan", () => {
				const above = ["a", at(200, -36)] as const;
				const [, beside] = chooseEdgeAnchors(
					[
						{ ...mainLineEdge, ...fromBody },
						{ ...link("beside", from, above), ...fromBody },
						link("into", ["i", at(0, -160)], above),
					],
					rows,
					axis,
				);

				expect(columnOf(from[1], beside.source.t)).toBeCloseTo(columnBeside, 6);
				expect(columnOf(above[1], beside.target.t)).toBeCloseTo(
					columnBeside,
					6,
				);
			});

			it("runs an edge entering beside it straight just past the end of that fan", () => {
				const above = ["a", at(0, -36)] as const;
				const [, beside] = chooseEdgeAnchors(
					[
						{ ...mainLineEdge, ...toBody },
						{ ...link("beside", above, to), ...toBody },
						link("out", above, ["o", at(200, -160)]),
					],
					rows,
					axis,
				);

				expect(columnOf(above[1], beside.source.t)).toBeCloseTo(
					columnBeside,
					6,
				);
				expect(columnOf(to[1], beside.target.t)).toBeCloseTo(columnBeside, 6);
			});
		});

		it("keeps another edge off a column the end at the middle would push it from", () => {
			// Two low boxes right beneath each other, the main line running to the lower.
			const upper = ["upper", at(200, -8, 30)] as const;
			const lower = ["lower", at(200, 22, 20)] as const;
			const [, beside] = chooseEdgeAnchors(
				[
					{ ...link("main", from, lower), isOnMainLine: true },
					link("beside", from, upper),
					link("into", ["i", at(0, -160)], upper),
				],
				rows,
				axis,
			);

			// The column would be 15px off the middle: the end stays level with upper's centre.
			expect(columnOf(from[1], beside.source.t)).toBeCloseTo(7, 6);
		});

		it.each([
			{ sourceAnchorRanges: { right: { min: 0.6, max: 1 } } },
			{ targetAnchorRanges: { left: { min: 0.6, max: 1 } } },
		])(
			"goes by the rules for any edge where a side cannot be met at its middle, %o",
			(anchorRanges) => {
				const [main] = chooseEdgeAnchors(
					[{ ...mainLineEdge, ...anchorRanges }],
					rows,
					axis,
				);

				expect(main.source.t).toBeGreaterThanOrEqual(0.6);
				expect(main.target.t).toBe(main.source.t);
			},
		);

		it("centres the edges bundled with it on both sides, straight, whatever else ends there", () => {
			const [main, back, lower, into] = chooseEdgeAnchors(
				[
					mainLineEdge,
					link("back", to, from),
					link("lower", from, ["l", at(200, 70)]),
					link("into", ["i", at(0, -40)], to),
				],
				rows,
				axis,
			);

			// 20px apart, 10px off the middle either way.
			for (const [fromEnd, toEnd, column] of [
				[main.source, main.target, 32 - 10],
				[back.target, back.source, 32 + 10],
			] as const) {
				expect(columnOf(from[1], fromEnd.t)).toBeCloseTo(column, 6);
				expect(columnOf(to[1], toEnd.t)).toBeCloseTo(column, 6);
			}
			// Past the two, though the full gap would take the others next to the corner.
			expect(lower.source.t).toBeCloseTo(0.9, 6);
			expect(into.target.t).toBeCloseTo(0.1, 6);
		});

		it.each([
			{ sourceAnchorRanges: { right: { min: 0.3, max: 0.7 } } },
			{ targetAnchorRanges: { left: { min: 0.3, max: 0.7 } } },
		])(
			"keeps such a bundle where both sides can be met, %o",
			(anchorRanges) => {
				const label = { width: 40, height: 40 };
				const anchors = chooseEdgeAnchors(
					[mainLineEdge, link("twin", from, to)].map((edge) => ({
						...edge,
						...anchorRanges,
						edge: { ...edge.edge, label },
					})),
					rows,
					axis,
				);

				// The labels want 50px between the two, the stretch has 0.4 of 64.
				expect(
					anchors.map(({ source, target }) => [source.t, target.t]),
				).toEqual([
					[expect.closeTo(0.3, 6), expect.closeTo(0.3, 6)],
					[expect.closeTo(0.7, 6), expect.closeTo(0.7, 6)],
				]);
			},
		);
	});

	describe("with tied ends", () => {
		/** The edge with an end tied that far down the box, on either side of it. */
		const tied = (
			edge: EdgeToAnchor,
			{ source, target }: { source?: number; target?: number },
		): EdgeToAnchor => {
			const toTie = (t: number) => ({ left: t, right: t });
			return {
				...edge,
				edge: {
					...edge.edge,
					...(source !== undefined ? { sourceTie: toTie(source) } : {}),
					...(target !== undefined ? { targetTie: toTie(target) } : {}),
				},
			};
		};
		const tall = ["tall", at(0, 0, 200)] as const;
		const other = ["other", at(200, 0, 200)] as const;

		it("puts one where it is tied, off the usable stretch too, and runs the free end level with it", () => {
			const [gp] = chooseEdgeAnchors(
				[
					{
						...tied(link("gp", g, p), { source: 0.25 }),
						sourceAnchorRanges: { right: { min: 0.5, max: 1 } },
					},
				],
				rows,
				axis,
			);

			expect(gp.source).toEqual({ side: "right", t: 0.25 });
			expect(columnOf(p[1], gp.target.t)).toBeCloseTo(16, 6);
		});

		it("lets edges tied to one place share the spot, and bundles none of them with a free edge", () => {
			const anchors = chooseEdgeAnchors(
				[
					link("free", tall, other),
					tied(link("row", tall, other), { source: 0.1, target: 0.9 }),
					tied(link("same", tall, other), { source: 0.1, target: 0.9 }),
					link("twin", tall, other),
				],
				rows,
				axis,
			);

			expect(anchors.map(({ source, target }) => [source.t, target.t])).toEqual(
				[
					[expect.closeTo(0.45, 6), expect.closeTo(0.45, 6)],
					[0.1, 0.9],
					[0.1, 0.9],
					[expect.closeTo(0.55, 6), expect.closeTo(0.55, 6)],
				],
			);
		});

		it("moves the free ends on its side an end spacing off it and off each other", () => {
			// Level with the middle of tall, where the tied end is, and 10px below it.
			const [level, row, lower] = chooseEdgeAnchors(
				[
					link("level", tall, ["l", at(200, 68)]),
					tied(link("row", tall, ["r", at(400, 300)]), { source: 0.5 }),
					link("lower", tall, ["m", at(300, 78)]),
				],
				rows,
				axis,
			);

			expect(row.source.t).toBe(0.5);
			expect(columnOf(tall[1], level.source.t)).toBeCloseTo(80, 6);
			expect(columnOf(tall[1], lower.source.t)).toBeCloseTo(120, 6);
		});

		it("moves a free end past the tied one where one placed before it leaves no room on its own side", () => {
			// Headed for 70, 90 and 110, the tied end at 100: 80 would come 10px from the first.
			const anchors = chooseEdgeAnchors(
				[
					link("first", tall, ["f", at(200, 38)]),
					link("second", tall, ["s", at(300, 58)]),
					link("third", tall, ["t", at(400, 78)]),
					tied(link("row", tall, ["r", at(500, 300)]), { source: 0.5 }),
				],
				rows,
				axis,
			);

			expect(
				anchors.map(({ source }) => Math.round(columnOf(tall[1], source.t))),
			).toEqual([70, 120, 140, 100]);
		});

		it("gives way alike to an end that is no edge's of these", () => {
			const [level] = chooseEdgeAnchors(
				[link("level", tall, ["l", at(200, 68)])],
				rows,
				axis,
				[
					{ ownerId: "tall", side: "right", t: 0.5 },
					{ ownerId: "tall", side: "left", t: 0.4 },
				],
			);

			expect(columnOf(tall[1], level.source.t)).toBeCloseTo(80, 6);
		});

		it("leaves a free end where it was on a side with no room off the tied one", () => {
			const low = ["low", at(0, 0, 30)] as const;
			const [free] = chooseEdgeAnchors(
				[
					link("free", low, ["f", at(200, 0, 30)]),
					tied(link("row", low, ["r", at(200, 100)]), { source: 0.5 }),
				],
				rows,
				axis,
			);

			expect(free.source.t).toBe(0.5);
		});

		it.each([
			["leaves", "g", "right", 26 / 64, [46, 32]],
			["comes to", "p", "left", 16 / 64, [42, 46]],
		] as const)(
			"keeps two shared sides' edge off a column too near one on the side it %s",
			(_, ownerId, side, ratio, columns) => {
				const [gp] = chooseEdgeAnchors(
					[
						link("gp", g, p),
						link("gs", g, sql),
						link("rp", ["r", at(0, 140)], p),
					],
					rows,
					axis,
					[{ ownerId, side, t: ratio }],
				);

				// Free of the end at y 26, the edge would run along y 26.3 (see the first case):
				// each end stands as where no such column is found, the one beside it 20 off it.
				expect([
					columnOf(g[1], gp.source.t),
					columnOf(p[1], gp.target.t),
				]).toEqual(columns);
			},
		);

		describe("on a side a main line meets", () => {
			const from = ["from", at(0, 0, 128)] as const;
			const to = ["to", at(200, 0, 128)] as const;
			const mainLineEdge = { ...link("main", from, to), isOnMainLine: true };
			const row = tied(link("row", from, ["r", at(200, 300)]), { source: 0.5 });
			const columnsOf = ({
				source,
				target,
			}: ReturnType<typeof chooseEdgeAnchors>[number]) => [
				columnOf(from[1], source.t),
				columnOf(to[1], target.t),
			];

			it("slides the line past it, straight all the same", () => {
				const [main] = chooseEdgeAnchors([mainLineEdge, row], rows, axis);

				expect(columnsOf(main)).toEqual([44, 44]);
			});

			it("slides the edges bundled with the line along with it, as far apart as they were", () => {
				const [main, twin] = chooseEdgeAnchors(
					[mainLineEdge, link("twin", from, to), row],
					rows,
					axis,
				);

				// 54 and 74 around the middle, then 30 up to where both are clear of 64.
				expect(columnsOf(main)).toEqual([24, 24]);
				expect(columnsOf(twin)).toEqual([44, 44]);
			});

			it("leaves an edge between the line's two boxes where that is tied", () => {
				const [main, tiedTwin] = chooseEdgeAnchors(
					[
						mainLineEdge,
						tied(link("twin", from, to), { source: 0.1, target: 0.9 }),
					],
					rows,
					axis,
				);

				expect(columnsOf(main)).toEqual([64, 64]);
				expect([tiedTwin.source.t, tiedTwin.target.t]).toEqual([0.1, 0.9]);
			});

			it("gives way like any other end where no straight way past is left", () => {
				const taken = [24, 44, 84, 104].map((y) => ({
					ownerId: "to",
					side: "left" as const,
					t: y / 128,
				}));
				const [main] = chooseEdgeAnchors(
					[mainLineEdge, row],
					rows,
					axis,
					taken,
				);

				// Clear of the tied end at 64; the other side's own middle is clear already.
				expect(columnsOf(main)).toEqual([44, 64]);
			});
		});
	});
});
