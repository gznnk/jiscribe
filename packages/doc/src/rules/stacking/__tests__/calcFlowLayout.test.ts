import { describe, expect, it } from "vitest";

import { calcFlowLayout } from "../calcFlowLayout";

const frame = { x: 100, y: 50, width: 300, padding: 20, gap: 10 };

describe("calcFlowLayout", () => {
	it("gives an empty flow the placeholder's height inside its padding", () => {
		expect(calcFlowLayout(frame, [])).toEqual({
			childPositions: [],
			height: 2 * 20 + 40,
		});
	});

	it("puts one child at the padding's corner, the flow hugging it", () => {
		expect(calcFlowLayout(frame, [{ width: 100, height: 30 }])).toEqual({
			childPositions: [{ x: 120, y: 70 }],
			height: 20 + 30 + 20,
		});
	});

	it("stacks several children a gap apart, left-aligned whatever their width", () => {
		expect(
			calcFlowLayout(frame, [
				{ width: 100, height: 30 },
				{ width: 50, height: 5 },
				{ width: 260, height: 12 },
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

	it("leaves a child wider than the room inside the padding unshrunk and left-aligned", () => {
		const layout = calcFlowLayout(frame, [{ width: 1000, height: 30 }]);

		expect(layout.childPositions).toEqual([{ x: 120, y: 70 }]);
		expect(layout.height).toBe(70);
	});

	it("stacks a child given no size as if absent: no height, no gap, no position", () => {
		expect(
			calcFlowLayout(frame, [
				null,
				{ width: 100, height: 30 },
				null,
				{ width: 100, height: 30 },
			]),
		).toEqual({
			childPositions: [null, { x: 120, y: 70 }, null, { x: 120, y: 110 }],
			height: 20 + 30 + 10 + 30 + 20,
		});
		expect(calcFlowLayout(frame, [null]).height).toBe(2 * 20 + 40);
	});
});
