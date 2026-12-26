import { describe, expect, it } from "vitest";

import { calcEmbeddedCanvasFit } from "../calcEmbeddedCanvasFit";

const frame = { x: 100, y: 50, width: 400, height: 200 };

/** Where an inner point lands in the outer space. */
const place = (
	fit: ReturnType<typeof calcEmbeddedCanvasFit>,
	point: { x: number; y: number },
) => ({
	x: point.x * fit.scale + fit.offsetX,
	y: point.y * fit.scale + fit.offsetY,
});

describe("calcEmbeddedCanvasFit", () => {
	it("keeps a box smaller than the frame at scale 1, centred", () => {
		const fit = calcEmbeddedCanvasFit(frame, {
			x: 10,
			y: 20,
			width: 100,
			height: 50,
		});

		expect(fit.scale).toBe(1);
		// The box's centre (60, 45) lands on the frame's (300, 150).
		expect(place(fit, { x: 60, y: 45 })).toEqual({ x: 300, y: 150 });
	});

	it("scales a box wider than the frame down to its width", () => {
		const fit = calcEmbeddedCanvasFit(frame, {
			x: 0,
			y: 0,
			width: 800,
			height: 100,
		});

		expect(fit.scale).toBe(0.5);
		expect(place(fit, { x: 0, y: 0 })).toEqual({ x: 100, y: 125 });
		expect(place(fit, { x: 800, y: 100 })).toEqual({ x: 500, y: 175 });
	});

	it("scales a box larger in both axes by the tighter one", () => {
		const fit = calcEmbeddedCanvasFit(frame, {
			x: -100,
			y: -100,
			width: 800,
			height: 800,
		});

		expect(fit.scale).toBe(0.25);
		expect(place(fit, { x: -100, y: -100 })).toEqual({ x: 200, y: 50 });
		expect(place(fit, { x: 700, y: 700 })).toEqual({ x: 400, y: 250 });
	});

	it("draws a document with no content at scale 1 from the frame's top-left", () => {
		expect(calcEmbeddedCanvasFit(frame, null)).toEqual({
			scale: 1,
			offsetX: 100,
			offsetY: 50,
		});
	});

	it("lets a side of 0 constrain nothing, centring it all the same", () => {
		const fit = calcEmbeddedCanvasFit(frame, {
			x: 0,
			y: 0,
			width: 0,
			height: 400,
		});

		expect(fit.scale).toBe(0.5);
		expect(place(fit, { x: 0, y: 200 })).toEqual({ x: 300, y: 150 });
	});

	it("stays at scale 1 for a box of no size at all", () => {
		const fit = calcEmbeddedCanvasFit(frame, {
			x: 5,
			y: 5,
			width: 0,
			height: 0,
		});

		expect(fit.scale).toBe(1);
		expect(place(fit, { x: 5, y: 5 })).toEqual({ x: 300, y: 150 });
	});

	it("gives scale 0 for a frame of no size, without NaN", () => {
		const fit = calcEmbeddedCanvasFit(
			{ x: 10, y: 20, width: 0, height: 0 },
			{ x: 0, y: 0, width: 100, height: 100 },
		);

		expect(fit).toEqual({ scale: 0, offsetX: 10, offsetY: 20 });
	});
});
