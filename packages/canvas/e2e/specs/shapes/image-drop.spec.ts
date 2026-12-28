import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import { dropFiles } from "../../support/dropFiles";
import { inShownScreen, selectors } from "../../support/selectors";

/**
 * Placing an image by dropping its file, with real files on disk: what a browser
 * decodes, and that the canvas keeps the bytes once the file is gone. The harness
 * finds `ok.png` in "the document's folder" and nothing else (see
 * e2e/harness/main.tsx); which drags are claimed is useImageDrop.test's.
 */

const SVG_TEXT =
	'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="red"/></svg>';

const DROP_POINT = { x: 500, y: 300 };

const DOC_WITH_CANVAS_TEXT = JSON.stringify({
	version: 1,
	root: [
		{
			id: "frame",
			type: "canvas",
			x: 300,
			y: 200,
			width: 200,
			height: 200,
			doc: { version: 1, root: [] },
		},
	],
});

/** The bytes of a PNG of the given size in px, as the page's own canvas encodes one. */
const makePng = async (
	page: Page,
	width: number,
	height: number,
): Promise<Buffer> => {
	const dataUrl = await page.evaluate(
		([pngWidth, pngHeight]) => {
			const canvasElement = document.createElement("canvas");
			canvasElement.width = pngWidth;
			canvasElement.height = pngHeight;
			return canvasElement.toDataURL("image/png");
		},
		[width, height],
	);
	return Buffer.from(dataUrl.split(",")[1], "base64");
};

let folder: string;

test.beforeEach(async () => {
	folder = await mkdtemp(join(tmpdir(), "jiscribe-image-drop-"));
});

test.afterEach(async () => {
	await rm(folder, { recursive: true, force: true });
});

test.describe("image drop", () => {
	test("places the file where it was dropped, and keeps drawing it once it is gone from disk", async ({
		canvas,
		page,
	}) => {
		const filePath = join(folder, "ok.png");
		await writeFile(filePath, await makePng(page, 120, 60));

		await dropFiles(page, [filePath], canvas.toScreen(DROP_POINT));

		const image = page.locator('image[data-image-src="ok.png"]');
		await expect(image).toHaveCount(1);
		const savedDoc = await canvas.savedDoc();
		expect(savedDoc.root).toEqual([
			expect.objectContaining({
				type: "image",
				src: "ok.png",
				x: DROP_POINT.x - 60,
				y: DROP_POINT.y - 30,
				width: 120,
				height: 60,
				lockAspectRatio: true,
			}),
		]);
		expect(await canvas.selectedObjectIds()).toEqual([savedDoc.root[0].id]);

		await rm(filePath);
		expect(await canvas.exportedSvgText()).toContain("data:image/png;base64,");

		await page.keyboard.press("Control+z");
		await expect(image).toHaveCount(0);
	});

	test("goes into the canvas object that is open, and shows in its frame", async ({
		canvas,
		page,
	}) => {
		await page.evaluate((text) => {
			(
				window as unknown as { __setHarnessDoc: (docText: string) => void }
			).__setHarnessDoc(text);
		}, DOC_WITH_CANVAS_TEXT);
		await expect(canvas.objectById("frame")).toHaveCount(1);
		const frameCenter = canvas.toScreen({ x: 400, y: 300 });
		await page.mouse.dblclick(frameCenter.x, frameCenter.y);
		const openedScreen = page.locator('[data-canvas-screen="opened"]');
		await expect(openedScreen).toHaveCount(1);
		const filePath = join(folder, "ok.png");
		await writeFile(filePath, await makePng(page, 120, 60));

		await dropFiles(page, [filePath], canvas.toScreen(DROP_POINT));

		await expect(
			openedScreen.locator('image[data-image-src="ok.png"]'),
		).toHaveCount(1);
		const savedDoc = await canvas.savedDoc();
		expect(savedDoc.root).toEqual([
			expect.objectContaining({
				id: "frame",
				doc: expect.objectContaining({
					root: [expect.objectContaining({ type: "image", src: "ok.png" })],
				}),
			}),
		]);

		// The first Escape drops the selection the image was placed with.
		await page.keyboard.press("Escape");
		await expect(
			page.locator(inShownScreen(selectors.selectionOutline)),
		).toHaveCount(0);
		await page.keyboard.press("Escape");
		await expect(openedScreen).toHaveCount(0);
		await expect(
			page.locator(
				'[data-embedded-canvas-drawing] image[data-image-src="ok.png"]',
			),
		).toHaveCount(1);
	});

	test("says where to put an image that is not in the folder", async ({
		canvas,
		page,
	}) => {
		const filePath = join(folder, "elsewhere.svg");
		await writeFile(filePath, SVG_TEXT);

		await dropFiles(page, [filePath], canvas.toScreen(DROP_POINT));

		await expect(
			page.locator('[data-notice-id="imageDropNotInFolder"]'),
		).toBeVisible();
		expect((await canvas.savedDoc()).root).toEqual([]);
	});

	test("refuses a file that is no image under an image's name", async ({
		canvas,
		page,
	}) => {
		const filePath = join(folder, "ok.png");
		await writeFile(filePath, "not a png");

		await dropFiles(page, [filePath], canvas.toScreen(DROP_POINT));

		await expect(
			page.locator('[data-notice-id="imageUnsupported"]'),
		).toBeVisible();
		expect((await canvas.savedDoc()).root).toEqual([]);
	});
});
