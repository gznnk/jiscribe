// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { UndrawnObjectMark } from "../UndrawnObjectMark";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLElement;
let root: Root;

beforeEach(() => {
	container = document.createElement("div");
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
});

/** Draws the mark of a state and reads back its box, or null for no mark. */
const drawMark = (objectState: object) => {
	act(() =>
		root.render(
			<svg>
				<UndrawnObjectMark objectId="a" objectState={objectState} />
			</svg>,
		),
	);
	const mark = container.querySelector("[data-undrawn-object]");
	const frameRect = mark?.querySelector('[data-kind="object"][data-id="a"]');
	if (!mark || !frameRect) {
		return null;
	}
	const [a, b, , , cx, cy] = (mark.getAttribute("transform") ?? "")
		.replace(/^matrix\(|\)$/g, "")
		.split(",")
		.map(Number);
	return {
		cx,
		cy,
		rotation: Math.round((Math.atan2(b, a) * 180) / Math.PI),
		x: Number(frameRect.getAttribute("x")),
		y: Number(frameRect.getAttribute("y")),
		width: Number(frameRect.getAttribute("width")),
		height: Number(frameRect.getAttribute("height")),
	};
};

const FRAME = { cx: 100, cy: 50, width: 80, height: 40 };

describe("UndrawnObjectMark", () => {
	it("covers the box of a frame, turned as the frame is", () => {
		expect(drawMark({ ...FRAME, rotation: 30, scaleX: -1, scaleY: 1 })).toEqual(
			{ ...FRAME, rotation: 30, x: -40, y: -20 },
		);
	});

	it("covers the extent of a line", () => {
		expect(
			drawMark({
				points: [
					{ x: 10, y: 20 },
					{ x: 110, y: 80 },
				],
			}),
		).toEqual({
			cx: 60,
			cy: 50,
			rotation: 0,
			x: -50,
			y: -30,
			width: 100,
			height: 60,
		});
	});

	it("draws a side shorter than 24 that long, about the same center", () => {
		expect(drawMark({ ...FRAME, width: 10 })).toMatchObject({
			cx: 100,
			x: -12,
			width: 24,
			height: 40,
		});
		expect(
			drawMark({
				points: [
					{ x: 0, y: 50 },
					{ x: 100, y: 50 },
				],
			}),
		).toMatchObject({ cy: 50, y: -12, width: 100, height: 24 });
	});

	it("draws the triangle 16 wide, in the middle", () => {
		drawMark(FRAME);
		const glyph = container.querySelector("[data-undrawn-object] > g");
		expect(glyph?.getAttribute("transform")).toBe(
			`translate(-8 -8) scale(${16 / 24})`,
		);
	});

	it("draws nothing, and does not throw, where the state holds no readable box", () => {
		for (const objectState of [
			{},
			{ ...FRAME, cx: Number.NaN },
			{ ...FRAME, width: "80" },
			{ ...FRAME, rotation: Number.NaN, scaleX: 1, scaleY: 1 },
			{ points: [] },
			{ points: [{ x: 0, y: null }] },
			{ points: "none" },
		]) {
			expect(drawMark(objectState)).toBeNull();
		}
	});
});
