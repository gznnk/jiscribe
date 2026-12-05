import { describe, expect, it } from "vitest";

import { calcFlowInsertSlots } from "../calcFlowInsertSlots";

// Content from y 70: the top padding band runs 50 to 70, its middle at 60.
const frame = { x: 100, y: 50, width: 300, padding: 20, gap: 10 };

const box = (height: number, y = 0) => ({ x: 120, y, width: 100, height });

describe("calcFlowInsertSlots", () => {
	it("gives an empty flow one place, in the middle of its box", () => {
		// 20 + 40 (the placeholder) + 20 high.
		expect(calcFlowInsertSlots(frame, [])).toEqual([{ index: 0, y: 90 }]);
	});

	it("puts one child between a place in each padding band", () => {
		// The child runs 70 to 100; the bottom band 100 to 120.
		expect(calcFlowInsertSlots(frame, [box(30)])).toEqual([
			{ index: 0, y: 60 },
			{ index: 1, y: 110 },
		]);
	});

	it("puts a place in the middle of every gap, read off the stack rather than where the boxes lie", () => {
		// 70-100, gap 100-110, 110-115, gap 115-125, 125-137, bottom band 137-157.
		expect(
			calcFlowInsertSlots(frame, [box(30, 500), box(5, -40), box(12)]),
		).toEqual([
			{ index: 0, y: 60 },
			{ index: 1, y: 105 },
			{ index: 2, y: 120 },
			{ index: 3, y: 147 },
		]);
	});

	it("honours the padding and the gap the flow states", () => {
		const roomy = { ...frame, padding: 40, gap: 30 };
		// 90-110, gap 110-140, 140-150, bottom band 150-190.
		expect(calcFlowInsertSlots(roomy, [box(20), box(10)])).toEqual([
			{ index: 0, y: 70 },
			{ index: 1, y: 125 },
			{ index: 2, y: 170 },
		]);
	});

	it("puts the first place on the top edge and the last on the bottom edge with no padding", () => {
		const tight = { ...frame, padding: 0 };
		expect(calcFlowInsertSlots(tight, [box(30)])).toEqual([
			{ index: 0, y: 50 },
			{ index: 1, y: 80 },
		]);
	});

	it("gives a child taking no room no place, the next place carrying the following index", () => {
		// 70-100, the null child, 110-120.
		expect(calcFlowInsertSlots(frame, [box(30), null, box(10)])).toEqual([
			{ index: 0, y: 60 },
			{ index: 2, y: 105 },
			{ index: 3, y: 130 },
		]);
		expect(calcFlowInsertSlots(frame, [null, box(30), null])).toEqual([
			{ index: 1, y: 60 },
			{ index: 3, y: 110 },
		]);
	});

	it("gives a flow whose children all take no room the one place of an empty flow, after them", () => {
		expect(calcFlowInsertSlots(frame, [null, null])).toEqual([
			{ index: 2, y: 90 },
		]);
	});
});
