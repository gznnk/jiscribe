import type { Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { createLayoutAxis } from "../../../shared/LayoutAxis";
import { calcMovesBeside } from "../calcMovesBeside";

const rect = (x: number, y: number, width: number, height: number): Rect => ({
	x,
	y,
	width,
	height,
});
const blockOf = (bounds: Rect, drawnBounds: Rect = bounds) => ({
	bounds,
	drawnBounds,
});

const SPACING = { nodeSpacing: 10, rankSpacing: 20 };

/** A narrow first rank with a wide one 100 below it. */
const FLOW = {
	bounds: rect(0, 0, 300, 140),
	drawnBoxes: [rect(100, 0, 100, 40), rect(0, 100, 300, 40)],
};

describe("calcMovesBeside", () => {
	it.each([
		["over the wide rank where it ends far enough above it", 80, 210],
		[
			"beside the wide rank where it comes nearer than the rank spacing",
			81,
			310,
		],
	])("sets a row after the flow %s", (_, height, x) => {
		const moves = calcMovesBeside(
			[blockOf(rect(0, 0, 50, height)), blockOf(rect(0, 0, 50, 30))],
			"after",
			FLOW,
			SPACING,
			createLayoutAxis("TB"),
			false,
		);

		expect(moves).toEqual([
			{ x, y: 0 },
			{ x: x + 60, y: 0 },
		]);
	});

	it("sets a row before the flow with its last block next to it", () => {
		const moves = calcMovesBeside(
			[blockOf(rect(0, 0, 50, 30)), blockOf(rect(0, 0, 70, 30))],
			"before",
			FLOW,
			SPACING,
			createLayoutAxis("TB"),
			false,
		);

		expect(moves).toEqual([
			{ x: -40, y: 0 },
			{ x: 20, y: 0 },
		]);
	});

	it("levels the blocks' own boxes at the far end where the first rank is there, and spaces what they draw", () => {
		const moves = calcMovesBeside(
			[
				blockOf(rect(0, 0, 50, 30), rect(-5, 0, 62, 48)),
				blockOf(rect(0, 0, 50, 60)),
			],
			"after",
			{ bounds: FLOW.bounds, drawnBoxes: [rect(0, 100, 300, 40)] },
			SPACING,
			createLayoutAxis("BT"),
			true,
		);

		expect(moves).toEqual([
			{ x: 315, y: 110 },
			{ x: 382, y: 80 },
		]);
	});

	it("reads the ranks along x where they run that way", () => {
		const [move] = calcMovesBeside(
			[blockOf(rect(0, 0, 30, 50))],
			"after",
			{
				bounds: rect(0, 0, 140, 300),
				drawnBoxes: [rect(0, 100, 40, 100), rect(100, 0, 40, 300)],
			},
			SPACING,
			createLayoutAxis("LR"),
			false,
		);

		expect(move).toEqual({ x: 0, y: 210 });
	});

	it("finds a flow beside a row of no extent with no rank spacing", () => {
		const [move] = calcMovesBeside(
			[blockOf(rect(0, 0, 50, 0))],
			"after",
			{ bounds: rect(0, 0, 100, 0), drawnBoxes: [rect(0, 0, 100, 0)] },
			{ nodeSpacing: 10, rankSpacing: 0 },
			createLayoutAxis("TB"),
			false,
		);

		expect(move).toEqual({ x: 110, y: 0 });
	});
});
