import type { Point } from "@jiscribe/geometry";

import { expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";

/**
 * The document the nested canvas specs work on: a `canvas` object holding two
 * rects and a connector between them, 400 × 240 in all, so its frame draws them
 * at half their size.
 */

export const FRAME = { x: 100, y: 100, width: 200, height: 120 };
export const NESTED_BACKGROUND = "#e8f0ff";

const frameDoc = {
	id: "frame",
	type: "canvas",
	...FRAME,
	doc: {
		version: 1,
		background: NESTED_BACKGROUND,
		root: [
			{
				id: "inner-a",
				type: "rect",
				x: 0,
				y: 0,
				width: 160,
				height: 100,
				fill: "#ff0000",
				text: "Inner",
			},
			{
				id: "inner-b",
				type: "rect",
				x: 240,
				y: 140,
				width: 160,
				height: 100,
				fill: "#3366ff",
			},
			{
				id: "inner-line",
				type: "connector",
				points: [],
				source: {
					owner: { id: "inner-a" },
					anchor: { kind: "connectPoint", id: "rightCenter" },
				},
				target: {
					owner: { id: "inner-b" },
					anchor: { kind: "connectPoint", id: "leftCenter" },
				},
			},
		],
	},
};

/**
 * Load a document holding a `canvas` object of id "frame" through the harness's
 * doc hook: drawn by hand, a frame is empty and of an id nobody chose.
 *
 * @param canvas - The canvas under test
 * @param doc - The whole outer document
 */
export async function loadDocWithFrame(
	canvas: CanvasDriver,
	doc: object,
): Promise<void> {
	await canvas.page.evaluate((text) => {
		const hook = (
			window as unknown as { __setHarnessDoc?: (docText: string) => void }
		).__setHarnessDoc;
		if (!hook) {
			throw new Error(
				"__setHarnessDoc is undefined (harness hook not installed)",
			);
		}
		hook(text);
	}, JSON.stringify(doc));
	await expect(canvas.objectById("frame")).toHaveCount(1);
}

/**
 * Load the document described above.
 *
 * @param canvas - The canvas under test
 * @param outerObjects - Objects drawn under the frame in the outer document
 *   (default none), as their Doc
 */
export async function loadNestedCanvasDoc(
	canvas: CanvasDriver,
	outerObjects: readonly object[] = [],
): Promise<void> {
	await loadDocWithFrame(canvas, {
		version: 1,
		root: [...outerObjects, frameDoc],
	});
}

type Fit = { offsetX: number; offsetY: number; scale: number };

/** The fit the nested drawing is placed with, read off its wrapper's transform. */
export async function readFit(canvas: CanvasDriver): Promise<Fit> {
	const transform = await canvas.page
		.locator("[data-nested-canvas-drawing]")
		.getAttribute("transform");
	const match = /^translate\((\S+) (\S+)\) scale\((\S+)\)$/.exec(
		transform ?? "",
	);
	if (match === null) {
		throw new Error(`unexpected nested drawing transform: ${transform}`);
	}
	return {
		offsetX: Number(match[1]),
		offsetY: Number(match[2]),
		scale: Number(match[3]),
	};
}

/** The outer point an inner point is drawn at. */
export const toOuter = (fit: Fit, point: Point): Point => ({
	x: fit.offsetX + point.x * fit.scale,
	y: fit.offsetY + point.y * fit.scale,
});
