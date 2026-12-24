import { describe, expect, it } from "vitest";

import { calcLabelBox } from "../calcLabelBox";

describe("calcLabelBox", () => {
	// Right 100, down 50, left 50: 200px in all.
	const path = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 50 },
		{ x: 50, y: 50 },
	];
	const size = { width: 40, height: 20 };

	it.each([
		[0, { x: 0, y: 0 }],
		[0.25, { x: 50, y: 0 }],
		[0.625, { x: 100, y: 25 }],
		[1, { x: 50, y: 50 }],
	])("centres the box at %s of the route", (position, centre) => {
		expect(calcLabelBox(path, { position, offset: 0 }, size)).toEqual({
			x: centre.x - 20,
			y: centre.y - 10,
			...size,
		});
	});

	it("sets it off to the right of the way the route runs there", () => {
		const centreAt = (position: number) => {
			const { x, y } = calcLabelBox(path, { position, offset: 12 }, size);
			return { x: x + 20, y: y + 10 };
		};

		// Running right, below the line; running down, left of it; running left, above it.
		expect(centreAt(0.25)).toEqual({ x: 50, y: 12 });
		expect(centreAt(0.625)).toEqual({ x: 88, y: 25 });
		expect(centreAt(0.875)).toEqual({ x: 75, y: 38 });
	});
});
