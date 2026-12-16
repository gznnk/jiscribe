import type { BoundingBox } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { calcAlignDeltas } from "../calcAlignDeltas";

/** A box by its top-left corner and size, the way the cases read them. */
const boxAt = (
	left: number,
	top: number,
	width: number,
	height: number,
): BoundingBox => ({ left, top, right: left + width, bottom: top + height });

/** Three boxes of different sizes, none sharing an edge. */
const BOXES: BoundingBox[] = [
	boxAt(10, 50, 20, 10),
	boxAt(40, 0, 60, 30),
	boxAt(0, 80, 10, 40),
];

describe("calcAlignDeltas", () => {
	it("brings each left edge onto the leftmost one, x only", () => {
		expect(calcAlignDeltas(BOXES, "left")).toEqual([
			{ x: -10, y: 0 },
			{ x: -40, y: 0 },
			{ x: 0, y: 0 },
		]);
	});

	it("brings each horizontal centre onto the centre of the box around them all", () => {
		// The box around them spans x 0..100, centre 50.
		expect(calcAlignDeltas(BOXES, "horizontalCenter")).toEqual([
			{ x: 30, y: 0 },
			{ x: -20, y: 0 },
			{ x: 45, y: 0 },
		]);
	});

	it("brings each right edge onto the rightmost one", () => {
		expect(calcAlignDeltas(BOXES, "right")).toEqual([
			{ x: 70, y: 0 },
			{ x: 0, y: 0 },
			{ x: 90, y: 0 },
		]);
	});

	it("brings each top edge onto the topmost one, y only", () => {
		expect(calcAlignDeltas(BOXES, "top")).toEqual([
			{ x: 0, y: -50 },
			{ x: 0, y: 0 },
			{ x: 0, y: -80 },
		]);
	});

	it("brings each vertical centre onto the centre of the box around them all", () => {
		// The box around them spans y 0..120, centre 60.
		expect(calcAlignDeltas(BOXES, "verticalCenter")).toEqual([
			{ x: 0, y: 5 },
			{ x: 0, y: 45 },
			{ x: 0, y: -40 },
		]);
	});

	it("brings each bottom edge onto the lowest one", () => {
		expect(calcAlignDeltas(BOXES, "bottom")).toEqual([
			{ x: 0, y: 60 },
			{ x: 0, y: 90 },
			{ x: 0, y: 0 },
		]);
	});

	it("moves nothing for boxes already aligned", () => {
		const aligned: BoundingBox[] = [boxAt(5, 0, 10, 10), boxAt(5, 40, 30, 10)];

		expect(calcAlignDeltas(aligned, "left")).toEqual([
			{ x: 0, y: 0 },
			{ x: 0, y: 0 },
		]);
	});

	it("returns no deltas for no boxes", () => {
		expect(calcAlignDeltas([], "left")).toEqual([]);
	});
});
