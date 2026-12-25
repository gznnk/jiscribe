import { describe, expect, it } from "vitest";

import { calcTextMenuPosition } from "../utils/calcTextMenuPosition";

const box = (left: number, top: number, width: number, height: number) => ({
	left,
	top,
	right: left + width,
	bottom: top + height,
});

const place = (
	first: ReturnType<typeof box>,
	last = first,
	obstacles: ReturnType<typeof box>[] = [],
) =>
	calcTextMenuPosition({
		lines: { first, last },
		frame: box(0, 0, 800, 600),
		menuSize: { width: 200, height: 40 },
		obstacles,
	});

describe("calcTextMenuPosition", () => {
	it("stands 8 px over the middle of what is selected of the first line", () => {
		expect(place(box(300, 200, 100, 20), box(100, 400, 50, 20))).toEqual({
			x: 250,
			y: 152,
		});
	});

	it("keeps 8 px from the sides", () => {
		expect(place(box(10, 200, 20, 20)).x).toBe(8);
		expect(place(box(780, 200, 20, 20)).x).toBe(592);
	});

	it("goes 8 px under the last line without room above, and over a pill's place", () => {
		const last = box(100, 80, 100, 20);
		expect(place(box(300, 47, 100, 20), last)).toEqual({ x: 50, y: 108 });
		expect(place(box(300, 48, 100, 20), last)).toEqual({ x: 250, y: 0 });
		expect(place(box(300, 60, 100, 20), last, [box(8, 8, 300, 40)])).toEqual({
			x: 50,
			y: 108,
		});
		// The pill is beside it.
		expect(place(box(300, 60, 100, 20), last, [box(8, 8, 200, 40)]).y).toBe(12);
	});

	it.each([
		["as long as the frame", box(300, -50, 100, 20), box(300, 580, 100, 20)],
		["scrolled out above", box(300, -90, 100, 20), box(300, -60, 100, 20)],
		["scrolled out below", box(300, 700, 100, 20), box(300, 900, 100, 20)],
	])("stands under the pills with a selection %s", (_what, first, last) => {
		expect(
			place(first, last, [box(8, 8, 300, 40), box(700, 8, 92, 44)]),
		).toEqual({ x: 250, y: 60 });
		expect(place(first, last).y).toBe(8);
	});
});
