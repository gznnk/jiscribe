import { describe, expect, it } from "vitest";

import { calcVertexInsertHandles } from "../calcVertexInsertHandles";

describe("calcVertexInsertHandles", () => {
	it("puts a handle at the midpoint of every straight segment, the closing one included", () => {
		expect(
			calcVertexInsertHandles(
				[
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
					{ x: 100, y: 50 },
				],
				true,
			),
		).toEqual([
			{ point: { x: 50, y: 0 }, segmentIndex: 0 },
			{ point: { x: 100, y: 25 }, segmentIndex: 1 },
			{ point: { x: 50, y: 25 }, segmentIndex: 2 },
		]);
	});

	it("puts a curved segment's handle on its curve at t = 0.5", () => {
		// Segment 1 runs (100,0) → (100,0)+(-20,-30) → (100,50) → (100,50):
		// at t = 0.5, (100 + 3·80 + 3·100 + 100) / 8 = 92.5 and
		// (0 + 3·(-30) + 3·50 + 50) / 8 = 13.75
		expect(
			calcVertexInsertHandles(
				[
					{ x: 0, y: 0, handleIn: { x: 0, y: 0 } },
					{ x: 100, y: 0, handleOut: { x: -20, y: -30 } },
					{ x: 100, y: 50 },
					{ x: 0, y: 50, handleOut: { x: 0, y: 0 } },
				],
				false,
			),
		).toEqual([
			{ point: { x: 50, y: 0 }, segmentIndex: 0 },
			{ point: { x: 92.5, y: 13.75 }, segmentIndex: 1 },
			{ point: { x: 50, y: 50 }, segmentIndex: 2 },
		]);
	});

	it("puts the closing segment's handle on its curve where the last handleOut or the first handleIn bends it", () => {
		// (100,50) → (100,50) → (0,0)+(-80,0) → (0,0): at t = 0.5,
		// x = (100 + 300 - 240 + 0) / 8 = 20, y = (50 + 150) / 8 = 25
		const handles = calcVertexInsertHandles(
			[
				{ x: 0, y: 0, handleIn: { x: -80, y: 0 } },
				{ x: 100, y: 0 },
				{ x: 100, y: 50 },
			],
			true,
		);
		expect(handles[2]).toEqual({ point: { x: 20, y: 25 }, segmentIndex: 2 });
	});

	it("places the handles where the caller says, the vertices' handles unread", () => {
		expect(
			calcVertexInsertHandles(
				[
					{ x: 0, y: 0 },
					{ x: 100, y: 0 },
				],
				false,
				[{ x: 40, y: 10 }],
			),
		).toEqual([{ point: { x: 40, y: 10 }, segmentIndex: 0 }]);
	});
});
