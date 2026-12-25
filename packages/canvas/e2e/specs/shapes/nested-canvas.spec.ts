import type { CanvasDoc, NestedCanvasDoc } from "@jiscribe/doc";

import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";

/**
 * A `canvas` object draws the document it holds inside its frame: fitted (scaled
 * down only) and centred, clipped to the frame, under a thin on-screen outline,
 * with the frame alone taking the pointer. The document is loaded through the
 * harness's doc hook: drawn by hand, a frame is empty and of an id nobody chose.
 */

const FRAME = { x: 100, y: 100, width: 200, height: 120 };
const NESTED_BACKGROUND = "#e8f0ff";

const docText = JSON.stringify({
	version: 1,
	root: [
		{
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
		},
	],
});

async function loadDoc(canvas: CanvasDriver) {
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
	}, docText);
	await expect(canvas.objectById("frame")).toHaveCount(1);
}

type Fit = { offsetX: number; offsetY: number; scale: number };

/** The fit the nested drawing is placed with, read off its wrapper's transform. */
async function readFit(canvas: CanvasDriver): Promise<Fit> {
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
const toOuter = (fit: Fit, point: { x: number; y: number }) => ({
	x: fit.offsetX + point.x * fit.scale,
	y: fit.offsetY + point.y * fit.scale,
});

/** Inner ids of every `canvas` object of a saved document, one list per frame. */
const nestedIdsOf = (doc: CanvasDoc): string[][] =>
	doc.root
		.filter((object) => object.type === "canvas")
		.map((object) =>
			(object as NestedCanvasDoc).doc.root.map((inner) => inner.id),
		);

test.describe("nested canvas", () => {
	test.beforeEach(async ({ canvas }) => {
		await loadDoc(canvas);
	});

	test("draws the nested document fitted into the frame", async ({
		canvas,
	}) => {
		const drawing = canvas.page.locator("[data-nested-canvas-drawing]");
		await expect(drawing).toHaveCount(1);
		await expect(drawing.locator('[data-id="inner-a"]').first()).toBeAttached();
		await expect(drawing.locator('[data-id="inner-b"]').first()).toBeAttached();

		const fit = await readFit(canvas);
		// 400 × 240 of content into 200 × 120: scaled down, centred.
		expect(fit.scale).toBeCloseTo(0.5, 3);
		const innerCenter = toOuter(fit, { x: 200, y: 120 });
		expect(innerCenter.x).toBeCloseTo(FRAME.x + FRAME.width / 2, 0);
		expect(innerCenter.y).toBeCloseTo(FRAME.y + FRAME.height / 2, 0);
	});

	test("a press on the inner drawing selects the frame", async ({ canvas }) => {
		const fit = await readFit(canvas);
		await canvas.selectAt(toOuter(fit, { x: 80, y: 50 }));

		expect(await canvas.selectedObjectIds()).toEqual(["frame"]);
	});

	test("offers resize handles and no rotation knob", async ({ canvas }) => {
		await canvas.selectAt({ x: FRAME.x + 10, y: FRAME.y + 10 });

		const controlIds = await canvas.visibleControlIds();
		expect(controlIds).toContain("transform/resize:bottomRight");
		expect(controlIds).not.toContain("transform/rotation");
	});

	test("a resize fits the drawing to the new frame", async ({ canvas }) => {
		const before = await readFit(canvas);
		await canvas.selectAt({ x: FRAME.x + 10, y: FRAME.y + 10 });
		await canvas.dragTransformHandle("bottomRight", { x: 900, y: 500 });

		await expect
			.poll(async () => (await readFit(canvas)).scale)
			.toBeGreaterThan(before.scale);
		const after = await readFit(canvas);
		expect(after.scale).toBeLessThanOrEqual(1);
		const saved = await canvas.savedDoc();
		const frame = saved.root.find(
			(object) => object.id === "frame",
		) as NestedCanvasDoc;
		expect(frame.width).toBeGreaterThan(FRAME.width);
		expect(frame.height).toBeGreaterThan(FRAME.height);
	});

	test("Duplicate gives a second frame whose document has fresh ids", async ({
		canvas,
	}) => {
		await canvas.selectAt({ x: FRAME.x + 10, y: FRAME.y + 10 });
		await canvas.duplicate();

		await expect(
			canvas.page.locator("[data-nested-canvas-drawing]"),
		).toHaveCount(2);
		const saved = await canvas.savedDoc();
		const [originalIds, copiedIds] = nestedIdsOf(saved);
		expect(originalIds).toEqual(["inner-a", "inner-b", "inner-line"]);
		expect(copiedIds).toHaveLength(3);
		for (const copiedId of copiedIds!) {
			expect(originalIds).not.toContain(copiedId);
		}

		const { createCanvasParser } = await import("@jiscribe/doc");
		expect(createCanvasParser().parse(JSON.stringify(saved)).kind).toBe("ok");

		// `url(#…)` is document-global: each frame clips to a path of its own.
		const clipPathIds = await canvas.page
			.locator("clipPath[id^='nestedCanvas-']")
			.evaluateAll((clipPaths) => clipPaths.map((clipPath) => clipPath.id));
		expect(new Set(clipPathIds).size).toBe(2);
	});

	test("an SVG export keeps the nested drawing and drops the outline", async ({
		canvas,
	}) => {
		const svgText = await canvas.exportedSvgText();
		const exported = await canvas.page.evaluate(
			({ text, background }) => {
				const svg = new DOMParser().parseFromString(text, "image/svg+xml");
				const clipPathIds = [...svg.querySelectorAll("clipPath")].map(
					(clipPath) => clipPath.id,
				);
				const clipped = [...svg.querySelectorAll("[clip-path]")].map((el) =>
					el.getAttribute("clip-path"),
				);
				const scaled = [...svg.querySelectorAll("[transform]")]
					.map((el) => el.getAttribute("transform") ?? "")
					.filter((transform) => /scale\(/.test(transform));
				// The export bakes each element's computed style into `style`.
				const innerA = svg.querySelector(
					'g[transform*="scale("] [data-id="inner-a"]',
				);
				const innerAStyle = innerA?.getAttribute("style") ?? null;
				const frameSizedRects = [...svg.querySelectorAll("rect")].filter(
					(rect) =>
						rect.closest("clipPath") === null &&
						rect.getAttribute("x") === "100" &&
						rect.getAttribute("y") === "100" &&
						rect.getAttribute("width") === "200" &&
						rect.getAttribute("height") === "120",
				);
				const backgrounds = frameSizedRects.filter(
					(rect) => rect.getAttribute("fill") === background,
				).length;
				const outlines = frameSizedRects.filter((rect) =>
					(rect.getAttribute("style") ?? "").includes("fill: none"),
				).length;
				return {
					clipPathIds,
					clipped,
					scaled,
					innerAStyle,
					backgrounds,
					outlines,
				};
			},
			{ text: svgText, background: NESTED_BACKGROUND },
		);

		expect(exported.clipPathIds.length).toBeGreaterThan(0);
		expect(exported.clipped).toContain(`url(#${exported.clipPathIds[0]})`);
		expect(exported.scaled.length).toBeGreaterThan(0);
		expect(exported.innerAStyle).toContain("fill: rgb(255, 0, 0)");
		expect(exported.backgrounds).toBe(1);
		expect(exported.outlines).toBe(0);
	});

	test("an SVG export carries the link and the grounds of a nested text", async ({
		canvas,
	}) => {
		const link = "https://example.com/docs";
		await loadHarnessDoc(
			canvas.page,
			JSON.stringify({
				version: 1,
				root: [
					{
						id: "frame",
						type: "canvas",
						...FRAME,
						doc: {
							version: 1,
							root: [
								{
									id: "inner-marked",
									type: "rect",
									x: 0,
									y: 0,
									width: 360,
									height: 200,
									text: [
										{ text: "docs", link, highlight: "#ffe08a" },
										{ text: " npm", code: true },
									],
								},
							],
						},
					},
				],
			}),
		);
		await expect(canvas.objectById("inner-marked")).toBeAttached();

		const exported = await canvas.page.evaluate(
			(svgText) => {
				const svg = new DOMParser().parseFromString(svgText, "image/svg+xml");
				const anchor = svg.querySelector('g[transform*="scale("] a');
				// The group a text and the grounds under it are exported in.
				const textGroup = anchor?.closest("text")?.parentElement;
				return {
					href: anchor?.getAttribute("href"),
					linkedText: anchor?.textContent,
					groundCount: textGroup?.querySelectorAll("rect").length,
				};
			},
			await canvas.exportedSvgText(),
		);
		expect(exported).toEqual({
			href: link,
			linkedText: "docs",
			groundCount: 2,
		});
	});

	test("a PNG export shows the nested drawing within the frame and no outline", async ({
		canvas,
	}) => {
		const fit = await readFit(canvas);
		const innerACenter = toOuter(fit, { x: 80, y: 30 });
		const capture = await canvas.page.evaluate(
			async ({ samplePoints }) => {
				const handle = (
					window as unknown as {
						__canvasHandle?: {
							export: {
								capturePng(options: {
									margin: number;
									scale: number;
								}): Promise<{
									blob: Blob;
									region: {
										x: number;
										y: number;
										width: number;
										height: number;
									};
									pixelWidth: number;
									pixelHeight: number;
								} | null>;
							};
						} | null;
					}
				).__canvasHandle;
				if (!handle) {
					throw new Error("__canvasHandle is not published by this page");
				}
				const result = await handle.export.capturePng({ margin: 0, scale: 2 });
				if (result === null) {
					throw new Error("the canvas is not mounted");
				}
				const bitmap = await createImageBitmap(result.blob);
				const offscreen = new OffscreenCanvas(bitmap.width, bitmap.height);
				const context = offscreen.getContext("2d")!;
				context.drawImage(bitmap, 0, 0);
				const pixelAt = (point: { x: number; y: number }) => {
					const imageX = Math.floor(
						((point.x - result.region.x) / result.region.width) *
							result.pixelWidth,
					);
					const imageY = Math.floor(
						((point.y - result.region.y) / result.region.height) *
							result.pixelHeight,
					);
					return [
						...context.getImageData(
							Math.min(imageX, result.pixelWidth - 1),
							Math.min(imageY, result.pixelHeight - 1),
							1,
							1,
						).data,
					];
				};
				return {
					region: result.region,
					samples: samplePoints.map(pixelAt),
				};
			},
			{
				samplePoints: [
					innerACenter,
					// The frame's left edge, halfway down: the outline would sit here.
					{ x: FRAME.x, y: FRAME.y + FRAME.height / 2 },
				],
			},
		);

		// The frame alone is the content's extent.
		expect(capture.region).toEqual(FRAME);
		const [innerAPixel, edgePixel] = capture.samples;
		expect(innerAPixel!.slice(0, 3)).toEqual([255, 0, 0]);
		// #e8f0ff, the nested background, not the outline's grey.
		expect(edgePixel!.slice(0, 3)).toEqual([0xe8, 0xf0, 0xff]);
	});
});
