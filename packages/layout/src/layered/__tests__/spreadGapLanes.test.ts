import { describe, expect, it } from "vitest";

import { spreadGapLanes } from "../spreadGapLanes";

/** A route down from (fromX, 0) through the gap midline y = 100 to (toX, 200). */
const routeThroughGap = (fromX: number, toX: number) => [
	{ x: fromX, y: 0 },
	{ x: fromX, y: 100 },
	{ x: toX, y: 100 },
	{ x: toX, y: 200 },
];

describe("spreadGapLanes", () => {
	it("leaves a gap with one run alone", () => {
		const path = routeThroughGap(0, 300);

		spreadGapLanes([path], "TB", 80);

		expect(path.map(({ y }) => y)).toEqual([0, 100, 100, 200]);
	});

	it("puts two overlapping rightward runs on lanes so that neither crosses the other", () => {
		const wide = routeThroughGap(0, 200);
		const narrow = routeThroughGap(100, 300);

		spreadGapLanes([wide, narrow], "TB", 80);

		// narrow's drop at x=100 would cut wide's run if it lay above it, so narrow goes
		// on the upper lane; the two lanes sit 16px apart around the midline.
		expect(narrow[1].y).toBe(92);
		expect(wide[1].y).toBe(108);
		expect(wide[1].x).toBe(0);
		expect(wide[2]).toEqual({ x: 200, y: 108 });
	});

	it("widens a gap too narrow for its lanes and moves what lies beyond it", () => {
		const threeOverlapping = () => [
			routeThroughGap(0, 100),
			routeThroughGap(20, 120),
			routeThroughGap(40, 140),
		];
		const laneYs = (paths: ReturnType<typeof threeOverlapping>) =>
			paths.map((path) => path[1].y).sort((a, b) => a - b);

		// Boxes 40 either side of the midline leave 80 - 2 * 24 = 32 for the stack: the
		// three lanes at 16px steps just fit, centred on the midline.
		const roomy = threeOverlapping();
		for (const path of roomy) {
			path[0].y = 60;
			path[3].y = 140;
		}
		spreadGapLanes(roomy, "TB", 80);
		expect(laneYs(roomy)).toEqual([84, 100, 116]);
		expect(roomy[0][3].y).toBe(140);

		// Boxes 20 either side leave no room: the gap grows by the 32px the stack needs
		// plus the 8px it was short of two stubs, and the far box moves with it.
		const tight = threeOverlapping();
		for (const path of tight) {
			path[0].y = 80;
			path[3].y = 120;
		}
		const farBox = { x: 0, y: 120, width: 100, height: 50 };
		const nearBox = { x: 0, y: 30, width: 100, height: 50 };
		const container = { x: -10, y: 20, width: 120, height: 160 };
		spreadGapLanes(tight, "TB", 40, [], [farBox, nearBox, container]);
		expect(laneYs(tight)).toEqual([104, 120, 136]);
		expect(tight[0][3].y).toBe(160);
		expect(farBox.y).toBe(160);
		expect(nearBox.y).toBe(30);
		expect(container).toEqual({ x: -10, y: 20, width: 120, height: 200 });
	});

	it("keeps the lanes a stub's length past a visual margin facing the gap over a run", () => {
		const threeOverlapping = () =>
			[
				routeThroughGap(0, 100),
				routeThroughGap(20, 120),
				routeThroughGap(40, 140),
			].map((path) => {
				path[0].y = 60;
				path[3].y = 140;
				return path;
			});
		const laneYs = (paths: ReturnType<typeof threeOverlapping>) =>
			paths.map((path) => path[1].y).sort((a, b) => a - b);

		// A box ending at y = 60 with 10 drawn below it leaves 2 * 30 - 2 * 24 = 12 of
		// the 32 the stack needs: the gap grows by 20 and the lanes start 24 past it.
		const facing = threeOverlapping();
		const captioned = { x: -10, y: 20, width: 30, height: 40 };
		spreadGapLanes(
			facing,
			"TB",
			80,
			[],
			[captioned],
			[{ box: captioned, margin: { bottom: 10 } }],
		);
		expect(laneYs(facing)).toEqual([94, 110, 126]);
		expect(facing[0][3].y).toBe(160);

		// A margin clear of every run sideways, or on the side away from the gap, is no
		// concern of the lanes.
		const aside = threeOverlapping();
		const asideBox = { x: 300, y: 20, width: 30, height: 40 };
		const awayBox = { x: -10, y: 20, width: 30, height: 40 };
		spreadGapLanes(
			aside,
			"TB",
			80,
			[],
			[asideBox, awayBox],
			[
				{ box: asideBox, margin: { bottom: 10 } },
				{ box: awayBox, margin: { top: 10 } },
			],
		);
		expect(laneYs(aside)).toEqual([84, 100, 116]);

		// A box farther from the gap whose margin reaches nearer still is found too,
		// past one between them whose margin reaches no nearer.
		const reaching = threeOverlapping();
		const nearBox = { x: -10, y: 20, width: 30, height: 40 };
		const middleBox = { x: 30, y: 10, width: 20, height: 40 };
		const farBox = { x: 60, y: 0, width: 30, height: 30 };
		spreadGapLanes(
			reaching,
			"TB",
			80,
			[],
			[nearBox, middleBox, farBox],
			[
				{ box: nearBox, margin: { bottom: 5 } },
				{ box: middleBox, margin: { bottom: 1 } },
				{ box: farBox, margin: { bottom: 40 } },
			],
		);
		// 70 is 30 short of the midline: 2 * 30 - 2 * 24 = 12 of the 32 needed.
		expect(laneYs(reaching)).toEqual([94, 110, 126]);
	});

	it("keeps runs that do not overlap sideways on the midline together", () => {
		const leftward = routeThroughGap(200, 0);
		const rightward = routeThroughGap(260, 500);

		spreadGapLanes([leftward, rightward], "TB", 80);

		expect(leftward[1].y).toBe(100);
		expect(rightward[1].y).toBe(100);
	});

	it("keeps a lane carrying a label clear of the next by the label's height", () => {
		const wide = routeThroughGap(0, 200);
		const narrow = routeThroughGap(100, 300);

		spreadGapLanes([wide, narrow], "TB", 80, [
			{ point: { x: 100, y: 100 }, alongExtent: 24 },
			undefined,
		]);

		// 24 / 2 + 4 = 16 either side of the label... the lanes sit 16px apart at
		// least, here (24 + 0) / 2 + 4 = 16 as well; with a taller label they part more.
		expect(Math.abs(wide[1].y - narrow[1].y)).toBe(16);

		const tall = routeThroughGap(0, 200);
		const other = routeThroughGap(100, 300);
		spreadGapLanes([tall, other], "TB", 80, [
			{ point: { x: 100, y: 100 }, alongExtent: 40 },
			undefined,
		]);
		expect(Math.abs(tall[1].y - other[1].y)).toBe(24);
	});

	it("spreads along x for a left-to-right flow", () => {
		const toPath = (fromY: number, toY: number) => [
			{ x: 0, y: fromY },
			{ x: 100, y: fromY },
			{ x: 100, y: toY },
			{ x: 200, y: toY },
		];
		const paths = [toPath(0, 50), toPath(60, 120)];

		spreadGapLanes(paths, "LR", 80);

		expect(new Set(paths.map((path) => path[1].x)).size).toBe(2);
		expect(paths.every((path) => path[1].x === path[2].x)).toBe(true);
	});

	describe("a route going on where another comes from", () => {
		/** The lanes of one from x 0 to 100 and one from `fromX` to 200, an end there tied or none. */
		const lanesOf = (
			fromX: number,
			tied?: "end of the first" | "start of the second",
		): number[] => {
			const first = routeThroughGap(0, 100);
			const second = routeThroughGap(fromX, 200);
			const isFirst = tied === "end of the first";
			spreadGapLanes(
				[first, second],
				"TB",
				80,
				[],
				[],
				[],
				tied === undefined
					? []
					: [
							{
								tip: isFirst ? first[3] : second[0],
								isAhead: !isFirst,
								isTied: true,
							},
						],
			);
			return [first[1].y, second[1].y];
		};

		it.each(["end of the first", "start of the second"] as const)(
			"takes the lane past the other's, the two on one line between them no longer, with the %s tied",
			(tied) => {
				expect(lanesOf(100, tied)).toEqual([108, 92]);
				expect(lanesOf(100)).toEqual([92, 108]);
			},
		);

		it("does so for two that near one line too", () => {
			expect(lanesOf(103, "start of the second")).toEqual([108, 92]);
			expect(lanesOf(104, "start of the second")).toEqual([92, 108]);
		});

		it("keeps two that change places a lane apart, on one line either way round", () => {
			const paths = [routeThroughGap(0, 100), routeThroughGap(100, 0)];
			spreadGapLanes(
				paths,
				"TB",
				80,
				[],
				[],
				[],
				paths.map(([tip]) => ({ tip, isAhead: true, isTied: true })),
			);

			expect(paths.map((path) => path[1].y).sort((a, b) => a - b)).toEqual([
				92, 108,
			]);
		});
	});

	describe("facing arrowheads", () => {
		/** Routes through a gap whose boxes stand 40 either side of its midline, y = 100. */
		const through = (...runs: readonly (readonly [number, number])[]) =>
			runs.map(([fromX, toX]) => {
				const path = routeThroughGap(fromX, toX);
				path[0].y = 60;
				path[3].y = 140;
				return path;
			});
		/** One pointing up at the box above the gap, met at x `tipX`. */
		const below = (tipX: number, length: number) => ({
			tip: { x: tipX, y: 60 },
			isAhead: true,
			isTied: true,
			arrowhead: { length, halfWidth: 9 },
		});
		/** One pointing down at the box below the gap. */
		const above = (tipX: number, length: number) => ({
			tip: { x: tipX, y: 140 },
			isAhead: false,
			isTied: true,
			arrowhead: { length, halfWidth: 9 },
		});
		const spread = (
			paths: ReturnType<typeof through>,
			arrowheads: ReturnType<typeof below>[],
		) => {
			spreadGapLanes(paths, "TB", 80, [], [], [], arrowheads);
			return {
				lanes: paths.map((path) => path[1].y).sort((a, b) => a - b),
				gapEnd: paths[0][3].y,
			};
		};

		it("leaves a run alone in its gap on the midline until one reaches past that", () => {
			// 32 long and 8 kept past it: just as far as the midline.
			expect(spread(through([0, 300]), [below(0, 32)])).toEqual({
				lanes: [100],
				gapEnd: 140,
			});
			expect(spread(through([0, 300]), [below(0, 36)])).toEqual({
				lanes: [104],
				gapEnd: 140,
			});
			expect(spread(through([0, 300]), [above(300, 36)])).toEqual({
				lanes: [96],
				gapEnd: 140,
			});
		});

		it("moves a stack of lanes off the midline to clear a longer one on one side", () => {
			expect(spread(through([0, 200], [100, 300]), [below(0, 30)])).toEqual({
				lanes: [98, 114],
				gapEnd: 140,
			});
		});

		it("widens the gap by what the lanes lack between those on either side, and no more", () => {
			// 2px of room either side of the midline for a stack 16 wide.
			expect(
				spread(through([0, 200], [100, 300]), [below(0, 30), above(300, 30)]),
			).toEqual({ lanes: [98, 114], gapEnd: 152 });
			// 2 before it and, down to a stub's length off the box, 16 after, for 32.
			expect(
				spread(through([0, 200], [20, 220], [40, 240]), [below(0, 30)]),
			).toEqual({ lanes: [98, 114, 130], gapEnd: 154 });
		});

		it("pays no heed to one no run passes in front of, or one reaching away from the gap", () => {
			const awayFromGap = { ...below(0, 36), isAhead: false };

			expect(
				spread(through([0, 300]), [below(-9, 36), below(400, 36), awayFromGap])
					.lanes,
			).toEqual([100]);
			expect(spread(through([0, 300]), [below(-8, 36)]).lanes).toEqual([104]);
		});
	});
});
