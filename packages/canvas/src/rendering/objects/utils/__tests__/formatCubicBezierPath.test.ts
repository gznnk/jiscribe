import { describe, expect, it } from "vitest";

import { formatCubicBezierPath } from "../formatCubicBezierPath";

describe("formatCubicBezierPath", () => {
	it("moves to the first start and writes one C per curve", () => {
		expect(
			formatCubicBezierPath([
				{
					p0: { x: 0, y: 0 },
					control1: { x: 10, y: 0 },
					control2: { x: 20, y: 10 },
					p3: { x: 30, y: 10 },
				},
				{
					p0: { x: 30, y: 10 },
					control1: { x: 40, y: 10 },
					control2: { x: 50, y: 0 },
					p3: { x: 60, y: 0 },
				},
			]),
		).toBe("M 0,0 C 10,0 20,10 30,10 C 40,10 50,0 60,0");
	});

	it("is empty for no curves", () => {
		expect(formatCubicBezierPath([])).toBe("");
	});
});
