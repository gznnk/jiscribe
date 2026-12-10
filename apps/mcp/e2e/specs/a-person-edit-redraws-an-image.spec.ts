import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CanvasDoc } from "@jiscribe/doc";
import {
	embedCanvasImageSource,
	readCanvasImageSource,
} from "@jiscribe/doc-tools/file";

import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectNoViewerError,
	selectObject,
	test,
} from "../support/fixtures";
import {
	canStartHeadlessChromium,
	headlessChromiumPath,
	NO_HEADLESS_CHROMIUM_REASON,
} from "../support/headlessChromium";

/** A 1x1 PNG: the image the file starts as, before anything draws it */
const ONE_PIXEL_PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

/** One large nudge, which the canvas moves the selection by */
const NUDGE_STEP = 10;

/** The width a PNG's IHDR chunk gives, in pixels */
const readPngWidth = (png: Buffer): number => png.readUInt32BE(16);

/** The x of the first shape in the document a .jis.png carries, or null */
const readEmbeddedFirstX = (png: Buffer): number | null => {
	const embeddedText = readCanvasImageSource(png, "png");
	if (embeddedText === null) {
		return null;
	}
	const embeddedDoc = JSON.parse(embeddedText) as { root: { x?: number }[] };
	return embeddedDoc.root[0]?.x ?? null;
};

// The save is drawn by the drawer the host launches window-less
test.use({ mcpEnv: { JISCRIBE_MCP_BROWSER: headlessChromiumPath } });

test("redraws a .jis.png on display with an edit made in the page", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	test.skip(!canStartHeadlessChromium, NO_HEADLESS_CHROMIUM_REASON);
	const imagePath = join(workspace.dirPath, "drawing.jis.png");
	const before = Buffer.from(
		embedCanvasImageSource(
			ONE_PIXEL_PNG,
			"png",
			// The file's form and the parsed form differ only in their types here
			JSON.parse(JSON.stringify(singleRectDoc())) as CanvasDoc,
		),
	);
	await writeFile(imagePath, before);
	await openInViewer(imagePath);

	await selectObject(canvas, SINGLE_RECT.id);
	await canvas.nudge("right", { large: true });

	// Polled rather than waited out: the write goes out after the save debounce
	// and a draw, and the image is what says it arrived
	await expect
		.poll(async () => readEmbeddedFirstX(await readFile(imagePath)), {
			message: "the nudge reaches the image's document once it is drawn",
		})
		.toBe(SINGLE_RECT.x + NUDGE_STEP);
	const after = await readFile(imagePath);
	// Drawn, not the one pixel it started as
	expect(readPngWidth(after)).toBeGreaterThan(1);
	await expectNoViewerError(page);
});
