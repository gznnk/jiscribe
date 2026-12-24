import type { CanvasDoc } from "@jiscribe/doc";
import {
	embedCanvasImageSource,
	resolveRenderBackground,
	resolveRenderContentMargin,
} from "@jiscribe/doc-tools/file";

import { createDocImageHandler } from "./docImageRoute";
import { createHarnessAssetHandler, HARNESS_ORIGIN } from "./harnessAssets";
import { launchBrowser } from "./launchBrowser";
import type { RenderOptions } from "./renderOptions";
import { HARNESS_GLOBAL } from "../../harness/harnessBridge";
import type {
	HarnessRenderRequest,
	HarnessRenderResult,
} from "../../harness/harnessBridge";

/** The rendered file, and what the caller is told about it. */
export type RenderedImage = {
	/** The bytes to write. */
	body: Buffer;
	/** Pixel size of a PNG; null for an SVG, whose size is its viewBox. */
	pixelSize: { width: number; height: number } | null;
	/** How the browser that drew it was found, for the command to report. */
	browserDescription: string;
	/**
	 * How many image shapes the page gave up waiting for and drew as
	 * placeholders; 0 on a run where every image landed.
	 */
	unsettledImageCount: number;
	/**
	 * Each image `src` whose file was served but did not decode as an image, so
	 * it was drawn as a placeholder; once per `src`. Not one of the files
	 * reported through `reportImageUnavailable`, nor of the unsettled ones.
	 */
	undecodableImageSources: string[];
};

/**
 * Draws a document in a real browser and gives back the image.
 *
 * The page it drives carries the same Canvas and the same eight shape plugins the
 * editor does, so the drawing is not a reimplementation of the rendering — it is
 * the rendering. What crosses the boundary is a document in, the image files it
 * names as the page asks for them, and the drawn image out.
 *
 * playwright-core is imported here rather than at the top of the program, so
 * `validate`, `diagnose` and `measure` never load a browser driver they have no
 * use for.
 *
 * @param doc - The document to draw, already parsed and validated; it is also what the image carries as its embedded source when `options.includeSource` is on, without the background the render paints
 * @param docDirPath - Directory the input file sits in; every image `src` is resolved against it and cannot leave it
 * @param options - Format, region, scale, background, whether to embed the document, and the browser to use
 * @param reportImageUnavailable - Told the reason for each image file the page asked for and could not get; the image is drawn as a placeholder, so the caller is what makes the gap visible
 * @returns The encoded image, its pixel size when it has one, what drew it, and the images it drew as placeholders for want of a file that loaded in time or decoded
 * @throws When no Chromium can be launched, or the page fails to produce an image
 */
export const renderDoc = async (
	doc: CanvasDoc,
	docDirPath: string,
	options: RenderOptions,
	reportImageUnavailable: (reason: string) => void,
): Promise<RenderedImage> => {
	const { chromium } = await import("playwright-core");
	const serveAsset = createHarnessAssetHandler();
	const serveDocImage = createDocImageHandler(
		docDirPath,
		reportImageUnavailable,
	);
	const { browser, description } = await launchBrowser(
		chromium,
		options.browser,
	);

	try {
		const context = await browser.newContext({
			viewport: { width: 1280, height: 800 },
			deviceScaleFactor: 1,
			// The rasterizer works in logical px and the scale is applied to the
			// canvas itself, so the device pixel ratio must not scale anything twice.
		});
		const page = await context.newPage();

		await page.route(`${HARNESS_ORIGIN}/**`, async (route) => {
			const requestUrl = new URL(route.request().url());
			const asset =
				serveDocImage(requestUrl) ?? serveAsset(requestUrl.pathname);
			if (asset === null) {
				await route.fulfill({ status: 404, body: "" });
				return;
			}
			await route.fulfill({
				status: 200,
				contentType: asset.contentType,
				body: asset.body,
			});
		});

		const pageErrors: string[] = [];
		page.on("pageerror", (error) => {
			pageErrors.push(error.message);
		});

		await page.goto(`${HARNESS_ORIGIN}/index.html`, { waitUntil: "load" });
		await page.waitForFunction((global) => global in window, HARNESS_GLOBAL, {
			timeout: 30_000,
		});

		const { doc: docToDraw, transparent } = resolveRenderBackground(
			doc,
			options.background,
		);
		const request: HarnessRenderRequest = {
			doc: docToDraw,
			format: options.format,
			region: options.region === "content" ? "content" : "viewport",
			margin: resolveRenderContentMargin(docToDraw),
			scale: options.scale,
			transparentBackground: transparent,
			includeSource: options.includeSource,
		};

		// As one string: handed over as an object, a request nested some 120
		// levels deep (60 groups inside one another) never gets an answer back.
		const result = await page.evaluate<HarnessRenderResult, [string, string]>(
			([global, requestJson]) =>
				(
					window as unknown as Record<
						string,
						{ render(input: unknown): Promise<HarnessRenderResult> }
					>
				)[global].render(JSON.parse(requestJson)),
			[HARNESS_GLOBAL, JSON.stringify(request)],
		);

		if (pageErrors.length > 0) {
			throw new Error(`the harness page failed: ${pageErrors.join("; ")}`);
		}

		const drawnBody =
			result.format === "svg"
				? Buffer.from(result.svg, "utf8")
				: Buffer.from(result.base64, "base64");
		return {
			// The page embedded the document it drew, which carries the background
			// the render painted; the image has to reopen as the one it was made from
			body: options.includeSource
				? Buffer.from(embedCanvasImageSource(drawnBody, result.format, doc))
				: drawnBody,
			pixelSize:
				result.format === "svg"
					? null
					: { width: result.pixelWidth, height: result.pixelHeight },
			browserDescription: description,
			unsettledImageCount: result.unsettledImageCount,
			undecodableImageSources: result.undecodableImageSources,
		};
	} finally {
		await browser.close();
	}
};
