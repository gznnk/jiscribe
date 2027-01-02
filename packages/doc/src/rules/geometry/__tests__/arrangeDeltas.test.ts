import type { Rect } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { OVER_ARGUMENT_LIMIT } from "../../../ops/__tests__/support/overArgumentLimit";
import { calcAlignDeltas, calcDistributeDeltas } from "../arrangeDeltas";

const box = (x: number, y: number, width: number, height = width): Rect => ({
	x,
	y,
	width,
	height,
});

describe("calcAlignDeltas", () => {
	// Around all three: x 0..100, y 0..120.
	const boxes = [box(10, 50, 20), box(40, 0, 60), box(0, 80, 40)];

	it.each([
		["left", [-10, -40, 0]],
		["centerX", [30, -20, 30]],
		["right", [70, 0, 60]],
		["top", [-50, 0, -80]],
		["centerY", [0, 30, -40]],
		["bottom", [50, 60, 0]],
	] as const)(
		"brings every %s onto that line of the box around them",
		(edge, deltas) => {
			expect(calcAlignDeltas(boxes, edge)).toEqual(deltas);
		},
	);

	it("returns nothing for no boxes and 0 for one", () => {
		expect(calcAlignDeltas([], "left")).toEqual([]);
		expect(calcAlignDeltas([box(10, 20, 30)], "bottom")).toEqual([0]);
	});
});

describe("calcDistributeDeltas", () => {
	// Ends at x 0..10 and 90..100; the middle one, 20 wide, at 15.
	const row = [box(0, 0, 10), box(15, 40, 20), box(90, 80, 10)];

	it("spaces the boxes between the first and the last with equal gaps", () => {
		// Gap (100 - 40) / 2 = 30: the middle one goes to 40.
		expect(calcDistributeDeltas(row, "horizontal")).toEqual([0, 25, 0]);
	});

	it("spaces along y for the vertical axis", () => {
		// y 0..10, 40..60, 80..90: gap (90 - 40) / 2 = 25, middle top at 35.
		expect(calcDistributeDeltas(row, "vertical")).toEqual([0, -5, 0]);
	});

	it("sets every gap to the spacing given, from the first box on", () => {
		expect(calcDistributeDeltas(row, "horizontal", 5)).toEqual([0, 0, -50]);
		expect(calcDistributeDeltas(row, "horizontal", 0)).toEqual([0, -5, -60]);
		expect(calcDistributeDeltas(row, "horizontal", -5)).toEqual([0, -10, -70]);
	});

	it("orders the boxes by their leading edge, not their centre", () => {
		// The narrow one starts inside the wide one but centres before it.
		const boxes = [box(0, 0, 100), box(10, 0, 10), box(200, 0, 10)];

		// Gap (210 - 120) / 2 = 45: the narrow one goes to 145.
		expect(calcDistributeDeltas(boxes, "horizontal")).toEqual([0, 135, 0]);
	});

	it("keeps the boxes' own order between ties", () => {
		// Both start at 0; the first listed goes first.
		const boxes = [box(0, 0, 10), box(0, 0, 20), box(100, 0, 10)];

		expect(calcDistributeDeltas(boxes, "horizontal")).toEqual([0, 45, 0]);
		expect(
			calcDistributeDeltas([boxes[1], boxes[0], boxes[2]], "horizontal"),
		).toEqual([0, 55, 0]);
	});

	it("keeps the box that starts last in place, even when an earlier one reaches further", () => {
		// The room runs 0..30 for 120px of boxes: gap -45, so B ends up past C.
		const boxes = [box(0, 0, 100), box(10, 0, 10), box(20, 0, 10)];

		expect(calcDistributeDeltas(boxes, "horizontal")).toEqual([0, 45, 0]);
	});

	it("moves nothing when there is nothing between the ends to space", () => {
		expect(calcDistributeDeltas([], "horizontal")).toEqual([]);
		expect(calcDistributeDeltas(row.slice(0, 2), "horizontal")).toEqual([0, 0]);
		expect(calcDistributeDeltas(row.slice(0, 1), "horizontal", 10)).toEqual([
			0,
		]);
	});

	it("needs only two boxes when the spacing is given", () => {
		expect(calcDistributeDeltas(row.slice(0, 2), "horizontal", 5)).toEqual([
			0, 0,
		]);
		expect(calcDistributeDeltas(row.slice(0, 2), "horizontal", 0)).toEqual([
			0, -5,
		]);
	});
});

describe("calcAlignDeltas over many boxes", () => {
	it("aligns more boxes than a call can take as arguments", () => {
		const boxes: Rect[] = [];
		for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
			boxes.push(box(index, 0, 10));
		}

		const deltas = calcAlignDeltas(boxes, "right");

		expect(deltas).toHaveLength(OVER_ARGUMENT_LIMIT);
		expect(deltas[0]).toBe(OVER_ARGUMENT_LIMIT - 1);
		expect(deltas[OVER_ARGUMENT_LIMIT - 1]).toBe(0);
	});

	it("gives NaN for every box when one box's edge is NaN", () => {
		expect(
			calcAlignDeltas([box(0, 0, 10), box(NaN, 0, 10), box(5, 0, 10)], "left"),
		).toEqual([NaN, NaN, NaN]);
	});
});
