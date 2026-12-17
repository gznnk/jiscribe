import { describe, expect, it } from "vitest";

import { isPolyVertex } from "../isPolyVertex";

describe("isPolyVertex", () => {
	it("accepts a plain point and a vertex with finite handles", () => {
		expect(isPolyVertex({ x: 0, y: 0 })).toBe(true);
		expect(
			isPolyVertex({
				x: 0,
				y: 0,
				handleIn: { x: -1, y: 0 },
				handleOut: { x: 0, y: 0 },
			}),
		).toBe(true);
		expect(isPolyVertex({ x: 0, y: 0, handleIn: undefined })).toBe(true);
	});

	it("rejects a handle that is not a finite point", () => {
		expect(isPolyVertex({ x: 0, y: 0, handleIn: null })).toBe(false);
		expect(isPolyVertex({ x: 0, y: 0, handleIn: { x: 1 } })).toBe(false);
		expect(
			isPolyVertex({ x: 0, y: 0, handleOut: { x: Number.NaN, y: 0 } }),
		).toBe(false);
		expect(isPolyVertex({ x: 0, y: 0, handleOut: { x: Infinity, y: 0 } })).toBe(
			false,
		);
		expect(isPolyVertex({ x: 0, y: 0, handleOut: "1,2" })).toBe(false);
	});

	it("rejects what is not a point", () => {
		expect(isPolyVertex(null)).toBe(false);
		expect(isPolyVertex({ x: 0 })).toBe(false);
	});
});
