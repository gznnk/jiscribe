import { describe, expect, it } from "vitest";

import { calcFlowLayout } from "../calcFlowLayout";

// Room inside the padding: x from 120 to 380, 260 wide; content from y 70.
const frame = { x: 100, y: 50, width: 300, padding: 20, gap: 10 };

describe("calcFlowLayout", () => {
	it("gives an empty flow the placeholder's height inside its padding", () => {
		expect(calcFlowLayout(frame, [])).toEqual({
			childPositions: [],
			height: 2 * 20 + 40,
		});
	});

	it("puts one child at the content top, the flow hugging it", () => {
		expect(
			calcFlowLayout(frame, [{ x: 120, y: 900, width: 100, height: 30 }]),
		).toEqual({
			childPositions: [{ x: 120, y: 70 }],
			height: 20 + 30 + 20,
		});
	});

	it("stacks several children a gap apart in the order given, whatever their y", () => {
		expect(
			calcFlowLayout(frame, [
				{ x: 120, y: 500, width: 100, height: 30 },
				{ x: 120, y: -40, width: 50, height: 5 },
				{ x: 120, y: 0, width: 260, height: 12 },
			]),
		).toEqual({
			childPositions: [
				{ x: 120, y: 70 },
				{ x: 120, y: 110 },
				{ x: 120, y: 125 },
			],
			height: 20 + 30 + 10 + 5 + 10 + 12 + 20,
		});
	});

	it("puts every child at the inner left edge, wherever it lies across", () => {
		const layout = calcFlowLayout(frame, [
			{ x: -500, y: 0, width: 260, height: 30 },
			{ x: 200, y: 0, width: 260, height: 30 },
		]);

		expect(layout.childPositions).toEqual([
			{ x: 120, y: 70 },
			{ x: 120, y: 110 },
		]);
	});

	it("stacks a child given no box as if absent: no height, no gap, no position", () => {
		expect(
			calcFlowLayout(frame, [
				null,
				{ x: 120, y: 0, width: 100, height: 30 },
				null,
				{ x: 120, y: 0, width: 100, height: 30 },
			]),
		).toEqual({
			childPositions: [null, { x: 120, y: 70 }, null, { x: 120, y: 110 }],
			height: 20 + 30 + 10 + 30 + 20,
		});
		expect(calcFlowLayout(frame, [null]).height).toBe(2 * 20 + 40);
	});
});
