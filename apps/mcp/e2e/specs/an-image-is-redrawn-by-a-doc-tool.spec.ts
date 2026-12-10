import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { CanvasDoc } from "@jiscribe/doc";
import {
	embedCanvasImageSource,
	readCanvasImageSource,
} from "@jiscribe/doc-tools/file";

import { singleRectDoc } from "../support/canvasDocs";
import { expect, expectFileOnDisplay, test } from "../support/fixtures";
import {
	canStartHeadlessChromium,
	headlessChromiumPath,
	NO_HEADLESS_CHROMIUM_REASON,
} from "../support/headlessChromium";

/** A 1x1 PNG: the image file the diagram shows, and the image it starts as */
const ONE_PIXEL_PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

/** The width a PNG's IHDR chunk gives, in pixels */
const readPngWidth = (png: Buffer): number => png.readUInt32BE(16);

/**
 * Writes a .jis.png into `dirPath` carrying one image shape that names `src`,
 * drawn as the one pixel it starts as.
 *
 * @returns The image's path, and the bytes written there
 */
const writeImageNaming = async (
	dirPath: string,
	src: string,
): Promise<{ imagePath: string; before: Buffer }> => {
	const imagePath = join(dirPath, "figure.jis.png");
	const startDoc = JSON.parse(
		JSON.stringify({
			version: 1,
			root: [
				{ id: "logo", type: "image", x: 0, y: 0, width: 80, height: 60, src },
			],
		}),
	) as CanvasDoc;
	const before = Buffer.from(
		embedCanvasImageSource(ONE_PIXEL_PNG, "png", startDoc),
	);
	await writeFile(imagePath, before);
	return { imagePath, before };
};

test.use({ mcpEnv: { JISCRIBE_MCP_BROWSER: headlessChromiumPath } });

// The image is redrawn by the drawer the host launches window-less, through the
// launcher a user's machine goes through. Each test has a directory of its own
// for the image, apart from the workspace a viewer may show.
test.describe("a .jis.png edited by a document tool", () => {
	let imageDir = "";

	test.beforeEach(async () => {
		test.skip(!canStartHeadlessChromium, NO_HEADLESS_CHROMIUM_REASON);
		imageDir = await mkdtemp(join(tmpdir(), "jiscribe-e2e-image-"));
	});

	test.afterEach(async () => {
		if (imageDir !== "") {
			await rm(imageDir, { recursive: true, force: true });
		}
	});

	// The page Playwright drives is a viewer on a file of its own in another
	// directory, and is left showing what it showed
	test("is redrawn with the image file beside it, leaving the viewer on its own file", async ({
		mcp,
		workspace,
		openInViewer,
		page,
	}) => {
		const shownPath = await workspace.writeDoc(
			"drawing.jis.json",
			singleRectDoc(),
		);
		await openInViewer(shownPath);
		await writeFile(join(imageDir, "logo.png"), ONE_PIXEL_PNG);
		const { imagePath, before } = await writeImageNaming(imageDir, "logo.png");

		const added = await mcp.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 200, y: 0, text: "added" }],
		});

		expect(added.text).not.toContain("error:");
		// The image file beside it was read through the draw's grant, so it was
		// drawn as itself and not as a placeholder
		expect(added.text).not.toContain("placeholder");
		const after = await readFile(imagePath);
		expect(after.equals(before)).toBe(false);
		// Drawn, not the one pixel it started as: both shapes and the margin
		expect(readPngWidth(after)).toBeGreaterThan(200);
		const embeddedText = readCanvasImageSource(after, "png");
		expect(embeddedText).toContain('"added"');
		expect(embeddedText).toContain('"logo.png"');
		await expectFileOnDisplay(page, "drawing.jis.json");
	});

	test("says which image shapes it drew as placeholders, and still writes the image", async ({
		mcp,
	}) => {
		const { imagePath, before } = await writeImageNaming(
			imageDir,
			"missing.png",
		);

		const added = await mcp.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 200, y: 0, text: "added" }],
		});

		expect(added.text).not.toContain("error:");
		expect(added.text).toContain(
			"1 image shape(s) were drawn into the image as placeholders",
		);
		const after = await readFile(imagePath);
		expect(after.equals(before)).toBe(false);
		expect(readCanvasImageSource(after, "png")).toContain('"added"');
	});
});
