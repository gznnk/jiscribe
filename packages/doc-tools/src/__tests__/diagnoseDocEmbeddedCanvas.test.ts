import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { diagnoseDoc } from "../diagnoseDoc";
import { formatDiagnostics } from "../formatDiagnostics";
import { validateDoc } from "../validateDoc";

/** Parses the document, failing on anything the parser reports. */
const parseDoc = (source: object): CanvasDoc => {
	const result = validateDoc(JSON.stringify(source));
	if (result.doc === undefined || result.diagnostics.length > 0) {
		throw new Error(
			result.diagnostics.map((diagnostic) => diagnostic.message).join("; "),
		);
	}
	return result.doc;
};

/** A canvas object at the outer origin holding `root` as its embedded document. */
const canvasHolding = (id: string, root: object[]) => ({
	id,
	type: "canvas",
	x: 0,
	y: 0,
	width: 400,
	height: 300,
	doc: { version: 1, root },
});

const zeroWidthRect = (id: string) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 0,
	height: 40,
});

/** An svg object, set apart from the others so no other check has anything to say. */
const svg = (id: string, markup: string) => ({
	id,
	type: "svg",
	x: 0,
	y: 0,
	width: 40,
	height: 40,
	svgText: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${markup}</svg>`,
});

const SHADED_RECT =
	'<defs><linearGradient id="shade"><stop offset="0"/></linearGradient></defs><rect fill="url(#shade)"/>';

describe("diagnoseDoc on a file holding a canvas object", () => {
	it("checks the objects inside it, each finding carrying the canvas, straight after the canvas", () => {
		const diagnostics = diagnoseDoc(
			parseDoc({
				version: 1,
				root: [
					canvasHolding("canvas-1", [zeroWidthRect("inner")]),
					zeroWidthRect("outer"),
				],
			}),
		);

		expect(
			diagnostics.map(({ objectId, canvasId }) => ({ objectId, canvasId })),
		).toEqual([
			{ objectId: "inner", canvasId: "canvas-1" },
			{ objectId: "outer", canvasId: undefined },
		]);
		expect(formatDiagnostics(diagnostics)).toContain(
			"- warning inner (inside canvas canvas-1): ",
		);
	});

	it("names the nearest canvas for an object of a canvas inside it", () => {
		const diagnostics = diagnoseDoc(
			parseDoc({
				version: 1,
				root: [
					canvasHolding("canvas-1", [
						canvasHolding("canvas-2", [zeroWidthRect("deep")]),
						zeroWidthRect("inner"),
					]),
				],
			}),
		);

		expect(
			diagnostics.map(({ objectId, canvasId }) => ({ objectId, canvasId })),
		).toEqual([
			{ objectId: "deep", canvasId: "canvas-2" },
			{ objectId: "inner", canvasId: "canvas-1" },
		]);
	});

	it("reports a coordinate past the bound inside it", () => {
		const diagnostics = diagnoseDoc(
			parseDoc({
				version: 1,
				root: [
					canvasHolding("canvas-1", [
						{
							id: "far",
							type: "rect",
							x: 2000000,
							y: 0,
							width: 40,
							height: 40,
						},
					]),
				],
			}),
		);

		expect(diagnostics).toEqual([
			expect.objectContaining({
				objectId: "far",
				canvasId: "canvas-1",
				message: expect.stringMatching(/^far \(rect\) holds x 2000000, past/),
			}),
		]);
	});

	it("checks a connector's label inside it against the shapes it joins there", () => {
		const fixture = JSON.parse(
			readFileSync(
				fileURLToPath(
					new URL("./fixtures/labelOverflowing.jis.json", import.meta.url),
				),
				"utf8",
			),
		) as { root: object[] };

		const diagnostics = diagnoseDoc(
			parseDoc({
				version: 1,
				root: [canvasHolding("canvas-1", fixture.root)],
			}),
		);

		expect(diagnostics).toEqual([
			expect.objectContaining({
				objectId: "o2",
				canvasId: "canvas-1",
				message: expect.stringMatching(/only 120px is free between s2 and s3/),
			}),
		]);
	});

	it("compares svg ids across the whole file, the documents sharing one page", () => {
		const diagnostics = diagnoseDoc(
			parseDoc({
				version: 1,
				root: [
					svg("outer", SHADED_RECT),
					canvasHolding("canvas-1", [svg("inner", SHADED_RECT)]),
				],
			}),
		);

		expect(diagnostics).toEqual([
			expect.objectContaining({
				objectId: "inner",
				canvasId: "canvas-1",
				message: expect.stringContaining('"shade" (defined first by outer)'),
			}),
		]);
	});
});
