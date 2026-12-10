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

	it("skips a curved segment and keeps the others' own indices", () => {
		expect(
			calcVertexInsertHandles(
				[
					{ x: 0, y: 0, handleIn: { x: 0, y: 0 } },
					{ x: 100, y: 0, handleIn: { x: -20, y: -30 } },
					{ x: 100, y: 50 },
					{ x: 0, y: 50, handleOut: { x: 0, y: 0 } },
				],
				false,
			),
		).toEqual([
			{ point: { x: 100, y: 25 }, segmentIndex: 1 },
			{ point: { x: 50, y: 50 }, segmentIndex: 2 },
		]);
	});

	it("skips the closing segment where the last handleOut or the first handleIn bends it", () => {
		const handles = calcVertexInsertHandles(
			[
				{ x: 0, y: 0, handleIn: { x: -10, y: 10 } },
				{ x: 100, y: 0 },
				{ x: 100, y: 50 },
			],
			true,
		);
		expect(handles.map(({ segmentIndex }) => segmentIndex)).toEqual([0, 1]);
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
