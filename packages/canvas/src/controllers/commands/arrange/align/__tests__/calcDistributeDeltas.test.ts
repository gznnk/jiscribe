import type { BoundingBox } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { calcDistributeDeltas } from "../calcDistributeDeltas";

/** A box by its top-left corner and size, the way the cases read them. */
const boxAt = (
	left: number,
	top: number,
	width: number,
	height: number,
): BoundingBox => ({ left, top, right: left + width, bottom: top + height });

describe("calcDistributeDeltas", () => {
	it("spaces the boxes between the outermost two with equal gaps, x only", () => {
		// Ends: 0..10 and 90..100. Between: widths 20 and 10, so the gap is
		// (90 - 10 - 30) / 3 = 50 / 3.
		const boxes: BoundingBox[] = [
			boxAt(0, 0, 10, 10),
			boxAt(15, 30, 20, 10),
			boxAt(90, 60, 10, 10),
			boxAt(40, 90, 10, 10),
		];
		const gap = 50 / 3;

		const deltas = calcDistributeDeltas(boxes, "horizontal");

		expect(deltas[0]).toEqual({ x: 0, y: 0 });
		expect(deltas[2]).toEqual({ x: 0, y: 0 });
		expect(deltas[1].y).toBe(0);
		expect(deltas[1].x).toBeCloseTo(10 + gap - 15);
		expect(deltas[3].y).toBe(0);
		expect(deltas[3].x).toBeCloseTo(10 + gap + 20 + gap - 40);
	});

	it("spaces along y when vertical, leaving x alone", () => {
		const boxes: BoundingBox[] = [
			boxAt(0, 0, 10, 10),
			boxAt(30, 12, 10, 20),
			boxAt(60, 70, 10, 30),
		];

		// Gap: (70 - 10 - 20) / 2 = 20, so the middle box's top goes to 30.
		expect(calcDistributeDeltas(boxes, "vertical")).toEqual([
			{ x: 0, y: 0 },
			{ x: 0, y: 18 },
			{ x: 0, y: 0 },
		]);
	});

	it("orders by centre, not by the order given", () => {
		const boxes: BoundingBox[] = [
			boxAt(100, 0, 10, 10),
			boxAt(70, 0, 10, 10),
			boxAt(0, 0, 10, 10),
		];

		// Ends are boxes 2 (0..10) and 0 (100..110); box 1 goes to 50..60.
		expect(calcDistributeDeltas(boxes, "horizontal")).toEqual([
			{ x: 0, y: 0 },
			{ x: -20, y: 0 },
			{ x: 0, y: 0 },
		]);
	});

	it("breaks a tie of centres by the leading edge, then by the order given", () => {
		// Boxes 1 and 2 share centre 50; box 2 starts further left (30 < 40), so it
		// comes first. Boxes 3 and 4 share centre and leading edge; 3 comes first.
		const boxes: BoundingBox[] = [
			boxAt(0, 0, 10, 10),
			boxAt(40, 0, 20, 10),
			boxAt(30, 0, 40, 10),
			boxAt(75, 0, 10, 10),
			boxAt(75, 0, 10, 10),
			boxAt(190, 0, 10, 10),
		];
		// Between sizes: 40 + 20 + 10 + 10 = 80; gap = (190 - 10 - 80) / 5 = 20.
		// Placed in order 2, 1, 3, 4: 30..70, 90..110, 130..140, 160..170.

		expect(calcDistributeDeltas(boxes, "horizontal")).toEqual([
			{ x: 0, y: 0 },
			{ x: 50, y: 0 },
			{ x: 0, y: 0 },
			{ x: 55, y: 0 },
			{ x: 85, y: 0 },
			{ x: 0, y: 0 },
		]);
	});

	it("applies a negative gap as is, overlapping the boxes evenly", () => {
		// Ends 0..40 and 50..90, between 40 wide: gap = (50 - 40 - 40) / 2 = -15.
		const boxes: BoundingBox[] = [
			boxAt(0, 0, 40, 10),
			boxAt(30, 0, 40, 10),
			boxAt(50, 0, 40, 10),
		];

		expect(calcDistributeDeltas(boxes, "horizontal")).toEqual([
			{ x: 0, y: 0 },
			{ x: -5, y: 0 },
			{ x: 0, y: 0 },
		]);
	});

	it("moves nothing for boxes already evenly spaced", () => {
		const boxes: BoundingBox[] = [
			boxAt(0, 0, 10, 10),
			boxAt(20, 0, 10, 10),
			boxAt(40, 0, 10, 10),
		];

		expect(calcDistributeDeltas(boxes, "horizontal")).toEqual([
			{ x: 0, y: 0 },
			{ x: 0, y: 0 },
			{ x: 0, y: 0 },
		]);
	});

	it("moves nothing for fewer than 3 boxes", () => {
		expect(
			calcDistributeDeltas(
				[boxAt(0, 0, 10, 10), boxAt(50, 0, 10, 10)],
				"horizontal",
			),
		).toEqual([
			{ x: 0, y: 0 },
			{ x: 0, y: 0 },
		]);
	});
});
