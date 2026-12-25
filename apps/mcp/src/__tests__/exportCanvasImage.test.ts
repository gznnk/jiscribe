// The viewer's half of export_image: what it asks the canvas's export API for,
// what it refuses before drawing, and what it hands back. The canvas is a fake
// that records the options it was called with.

import type { AiHandleControl } from "@jiscribe/ai-tools/client";
import type {
	CanvasExportHandle,
	CanvasExportOptions,
	CanvasInteractionStatus,
	CanvasPngExportOptions,
} from "@jiscribe/canvas";
import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { exportCanvasImage } from "../viewer/exportCanvasImage";
import { MAX_EXPORTED_BASE64_LENGTH } from "../viewer/exportedImageOutcome";

const SVG_TEXT = '<svg xmlns="http://www.w3.org/2000/svg">é</svg>';

/** An export API answering with fixed bytes, noting down the options of each call */
const createRecordingExportHandle = (
	pngBytes: Uint8Array<ArrayBuffer> = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]),
	pngRegion = { x: -16, y: -16, width: 232, height: 132 },
): {
	exportHandle: CanvasExportHandle;
	pngOptions: (CanvasPngExportOptions | undefined)[];
	svgOptions: (CanvasExportOptions | undefined)[];
} => {
	const pngOptions: (CanvasPngExportOptions | undefined)[] = [];
	const svgOptions: (CanvasExportOptions | undefined)[] = [];
	return {
		exportHandle: {
			capturePng: async (options) => {
				pngOptions.push(options);
				const scale = options?.scale ?? 1;
				return {
					blob: new Blob([pngBytes]),
					region: pngRegion,
					pixelWidth: pngRegion.width * scale,
					pixelHeight: pngRegion.height * scale,
				};
			},
			toSvgString: async (options) => {
				svgOptions.push(options);
				return SVG_TEXT;
			},
		},
		pngOptions,
		svgOptions,
	};
};

/**
 * The parts of the canvas's way in an export reads; the rest would throw if it
 * were reached
 *
 * @param drawnIds The ids that draw something; any other id draws nothing
 * @param openCanvasId The canvas object the user has open; null (the
 *   default) for the outer canvas
 */
const createHandleControl = (
	drawnIds: readonly string[],
	openCanvasId: string | null = null,
): AiHandleControl =>
	({
		isAvailable: () => true,
		getInteractionStatus: () => ({ openCanvasId }) as CanvasInteractionStatus,
		measureVisualBounds: (ids: readonly string[]) =>
			ids.some((id) => drawnIds.includes(id))
				? { x: 0, y: 0, width: 200, height: 100 }
				: null,
	}) as Partial<AiHandleControl> as AiHandleControl;

/** A drawn document holding a rect of each of `rootIds` at its top level */
const drawnDocOf = (rootIds: readonly string[]): CanvasDoc => ({
	version: 1,
	root: rootIds.map(
		(id) =>
			({ id, type: "rect", x: 0, y: 0, width: 10, height: 10 }) as ObjectDoc,
	),
});

/** A drawn document holding r1, and canvas-1 whose own document holds a rect of each of `nestedIds` */
const nestedDrawnDocOf = (nestedIds: readonly string[]): CanvasDoc => ({
	version: 1,
	root: [
		...drawnDocOf(["r1"]).root,
		{
			id: "canvas-1",
			type: "canvas",
			x: 0,
			y: 0,
			width: 400,
			height: 300,
			doc: drawnDocOf(nestedIds),
		} as ObjectDoc,
	],
});

const OPEN_NOTE = 'The user has canvas "canvas-1" open';

describe("exportCanvasImage", () => {
	it("draws the whole drawing as a PNG at the scale asked, capped at 8192 px, without the source", async () => {
		const { exportHandle, pngOptions } = createRecordingExportHandle();

		const outcome = await exportCanvasImage(
			{ kind: "exportImage", format: "png", scale: 3 },
			exportHandle,
			createHandleControl(["r1"]),
			drawnDocOf(["r1"]),
		);

		expect(pngOptions).toEqual([
			{
				document: "open",
				region: "content",
				scale: 3,
				maxPixelSize: 8192,
				includeSource: false,
			},
		]);
		expect(outcome).toEqual({
			ok: true,
			text: "696 x 396 px (scale 3) of the whole drawing, covering world rect (-16, -16) 232 x 132 px",
			exportedImageBase64: "iVBORw==",
		});
	});

	it("says so when the cap scaled the PNG down", async () => {
		const { exportHandle } = createRecordingExportHandle(undefined, {
			x: 0,
			y: 0,
			width: 5000,
			height: 100,
		});

		const outcome = await exportCanvasImage(
			{ kind: "exportImage", format: "png", scale: 2 },
			exportHandle,
			createHandleControl(["r1"]),
			drawnDocOf(["r1"]),
		);

		expect(outcome.text).toContain(
			"scaled down from scale 2 to fit the 8192 px cap on the long edge",
		);
	});

	it("takes the extent of ids, isolated when asked", async () => {
		const { exportHandle, svgOptions } = createRecordingExportHandle();

		const outcome = await exportCanvasImage(
			{ kind: "exportImage", format: "svg", ids: ["r1"], isolate: true },
			exportHandle,
			createHandleControl(["r1"]),
			drawnDocOf(["r1", "r2"]),
		);

		expect(svgOptions).toEqual([
			{
				document: "open",
				region: { ids: ["r1"], isolate: true },
				includeSource: false,
			},
		]);
		expect(outcome.ok).toBe(true);
		expect(outcome.text).toBe('"r1"');
		expect(
			Buffer.from(outcome.exportedImageBase64 ?? "", "base64").toString("utf8"),
		).toBe(SVG_TEXT);
	});

	it("refuses an empty drawing rather than exporting the viewport", async () => {
		const { exportHandle, pngOptions } = createRecordingExportHandle();

		const outcome = await exportCanvasImage(
			{ kind: "exportImage", format: "png", scale: 2 },
			exportHandle,
			createHandleControl([]),
			drawnDocOf([]),
		);

		expect(outcome).toEqual({
			ok: false,
			text: "nothing is drawn yet, so there is nothing to export",
		});
		expect(pngOptions).toEqual([]);
	});

	it("refuses ids that draw nothing before drawing", async () => {
		const { exportHandle, svgOptions } = createRecordingExportHandle();

		const outcome = await exportCanvasImage(
			{ kind: "exportImage", format: "svg", ids: ["missing"] },
			exportHandle,
			createHandleControl(["r1"]),
			drawnDocOf(["r1"]),
		);

		expect(outcome.ok).toBe(false);
		expect(outcome.text).toContain('nothing to export at "missing"');
		expect(svgOptions).toEqual([]);
	});

	it("refuses an id inside a nested canvas before drawing", async () => {
		const { exportHandle, svgOptions } = createRecordingExportHandle();

		const outcome = await exportCanvasImage(
			{ kind: "exportImage", format: "svg", ids: ["r2"] },
			exportHandle,
			createHandleControl(["canvas-1", "r2"]),
			nestedDrawnDocOf(["r2"]),
		);

		expect(outcome.ok).toBe(false);
		expect(outcome.text).toContain('"r2" inside canvas "canvas-1"');
		expect(svgOptions).toEqual([]);
	});

	it("refuses an image too large for the answer frame, rather than sending it", async () => {
		const { exportHandle } = createRecordingExportHandle(
			new Uint8Array((MAX_EXPORTED_BASE64_LENGTH / 4) * 3 + 3),
		);

		const outcome = await exportCanvasImage(
			{ kind: "exportImage", format: "png", scale: 8 },
			exportHandle,
			createHandleControl(["r1"]),
			drawnDocOf(["r1"]),
		);

		expect(outcome.ok).toBe(false);
		expect(outcome.text).toContain("lower scale, or name fewer ids");
		expect(outcome).not.toHaveProperty("exportedImageBase64");
	});

	describe("while the user has a canvas object open", () => {
		it("asks whether that object's own document draws anything, and says whose picture it is", async () => {
			const { exportHandle, svgOptions } = createRecordingExportHandle();

			// Nothing of the outer document is on screen to be measured
			const outcome = await exportCanvasImage(
				{ kind: "exportImage", format: "svg" },
				exportHandle,
				createHandleControl(["r2"], "canvas-1"),
				nestedDrawnDocOf(["r2"]),
			);

			expect(outcome.ok).toBe(true);
			expect(outcome.text.startsWith(`the whole drawing\n${OPEN_NOTE}`)).toBe(
				true,
			);
			expect(svgOptions).toHaveLength(1);
		});

		it("refuses an empty nested document, the outer one drawing something or not", async () => {
			const { exportHandle, pngOptions } = createRecordingExportHandle();

			const outcome = await exportCanvasImage(
				{ kind: "exportImage", format: "png", scale: 2 },
				exportHandle,
				createHandleControl(["r1"], "canvas-1"),
				nestedDrawnDocOf([]),
			);

			expect(outcome.ok).toBe(false);
			expect(outcome.text).toContain("nothing is drawn yet");
			expect(outcome.text).toContain(OPEN_NOTE);
			expect(pngOptions).toEqual([]);
		});

		it("takes a nested id and refuses an outer one, the refusal saying what is open", async () => {
			const { exportHandle, pngOptions } = createRecordingExportHandle();
			const exportIds = (ids: string[]) =>
				exportCanvasImage(
					{ kind: "exportImage", format: "png", scale: 1, ids },
					exportHandle,
					createHandleControl(["r2"], "canvas-1"),
					nestedDrawnDocOf(["r2"]),
				);

			const nested = await exportIds(["r2"]);
			expect(nested.ok).toBe(true);
			expect(nested.text).toContain(OPEN_NOTE);

			const outer = await exportIds(["r1"]);
			expect(outer.ok).toBe(false);
			expect(outer.text).toContain('"r1" on the outer canvas');
			expect(outer.text).not.toContain(OPEN_NOTE);
			expect(pngOptions).toHaveLength(1);
		});

		it("exports what is still drawn when the file holds that object no more", async () => {
			const { exportHandle, svgOptions } = createRecordingExportHandle();

			const outcome = await exportCanvasImage(
				{ kind: "exportImage", format: "svg" },
				exportHandle,
				createHandleControl([], "canvas-1"),
				drawnDocOf(["r1"]),
			);

			expect(outcome.ok).toBe(true);
			expect(svgOptions).toHaveLength(1);
		});
	});

	it.each(["png", "svg"] as const)(
		"refuses a page document as %s, whether or not a canvas is mounted",
		async (format) => {
			const { exportHandle, pngOptions, svgOptions } =
				createRecordingExportHandle();
			const pageDoc: CanvasDoc = {
				version: 1,
				root: [
					{
						id: "body",
						type: "page",
						children: [{ id: "p1", type: "paragraph", text: "はじめに" }],
					} as ObjectDoc,
				],
			};

			for (const mountedHandle of [exportHandle, null]) {
				const outcome = await exportCanvasImage(
					{ kind: "exportImage", format, scale: 2 },
					mountedHandle,
					createHandleControl([]),
					pageDoc,
				);

				expect(outcome).toEqual({
					ok: false,
					text: "a page document cannot be drawn as a picture yet",
				});
			}
			expect([...pngOptions, ...svgOptions]).toEqual([]);
		},
	);

	it("answers with no canvas when none is mounted", async () => {
		const outcome = await exportCanvasImage(
			{ kind: "exportImage", format: "png", scale: 2 },
			null,
			createHandleControl(["r1"]),
			drawnDocOf(["r1"]),
		);

		expect(outcome).toEqual({
			ok: false,
			text: "no canvas is on screen right now, so there is nothing to export",
		});
	});
});
