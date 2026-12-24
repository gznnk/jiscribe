import { describe, expect, it } from "vitest";

import { type LinePoint, cutStubLoops } from "../cutStubLoops";

const at = (xi: number, yi: number): LinePoint => ({ xi, yi });

describe("cutStubLoops", () => {
	it("leaves a path that comes back to neither stub as it is", () => {
		const path = [at(0, 0), at(4, 0), at(4, 6), at(2, 6), at(2, 8), at(0, 8)];

		expect(cutStubLoops(path)).toEqual(path);
	});

	it("turns off the first stub where the path crosses it again", () => {
		expect(
			cutStubLoops([
				at(0, 5),
				at(4, 5),
				at(4, 3),
				at(2, 3),
				at(2, 9),
				at(8, 9),
			]),
		).toEqual([at(0, 5), at(2, 5), at(2, 9), at(8, 9)]);
	});

	it("turns onto the last stub where the path first crossed it", () => {
		expect(
			cutStubLoops([
				at(8, 0),
				at(2, 0),
				at(2, 7),
				at(4, 7),
				at(4, 5),
				at(0, 5),
			]),
		).toEqual([at(8, 0), at(2, 0), at(2, 5), at(0, 5)]);
	});

	it("cuts both ends of one path", () => {
		expect(
			cutStubLoops([
				at(0, 3),
				at(4, 3),
				at(4, 2),
				at(2, 2),
				at(2, 9),
				at(4, 9),
				at(4, 8),
				at(0, 8),
			]),
		).toEqual([at(0, 3), at(2, 3), at(2, 8), at(0, 8)]);
	});

	it("goes on from the last place it comes back to, the nearest the anchor on the way", () => {
		// Crossed at xi 3 first, then run along from xi 5 back to 1.
		expect(
			cutStubLoops([
				at(0, 4),
				at(6, 4),
				at(6, 2),
				at(3, 2),
				at(3, 7),
				at(5, 7),
				at(5, 4),
				at(1, 4),
				at(1, 9),
			]),
		).toEqual([at(0, 4), at(1, 4), at(1, 9)]);
	});

	it("joins two stubs that cross", () => {
		expect(
			cutStubLoops([at(0, 2), at(5, 2), at(5, 6), at(3, 6), at(3, 0)]),
		).toEqual([at(0, 2), at(3, 2), at(3, 0)]);
	});
});
