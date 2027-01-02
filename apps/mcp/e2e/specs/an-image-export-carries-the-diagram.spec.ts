import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { CanvasDoc } from "@jiscribe/doc";
import { readCanvasImageSource } from "@jiscribe/doc-tools/file";

import { singleRectDoc } from "../support/canvasDocs";
import { expect, test } from "../support/fixtures";
import {
	canStartHeadlessChromium,
	headlessChromiumPath,
	NO_HEADLESS_CHROMIUM_REASON,
} from "../support/headlessChromium";
import { readPngWidth } from "../support/pngFixtures";

/** The document a .jis.png on disk carries, parsed */
const readEmbeddedDoc = async (imagePath: string): Promise<CanvasDoc> => {
	const text = readCanvasImageSource(await readFile(imagePath), "png");
	if (text === null) {
		throw new Error(`${imagePath} carries no document`);
	}
	return JSON.parse(text) as CanvasDoc;
};

test.use({ mcpEnv: { JISCRIBE_MCP_BROWSER: headlessChromiumPath } });

// The images are drawn by the drawer the host launches window-less, through the
// launcher a user's machine goes through, and the viewer is a headless one: the
// browser Playwright drives is not involved.
test.describe("an image carrying its diagram, made through the MCP tools", () => {
	test.beforeEach(() => {
		test.skip(!canStartHeadlessChromium, NO_HEADLESS_CHROMIUM_REASON);
	});

	test("is written by export_image from the file on display, and edited by the document tools after", async ({
		mcp,
		workspace,
	}) => {
		const canvasPath = await workspace.writeDoc(
			"drawing.jis.json",
			singleRectDoc(),
		);
		const opened = await mcp.callTool("open_canvas", {
			path: canvasPath,
			headless: true,
		});
		expect(opened.text).not.toContain("error:");
		const imagePath = join(workspace.dirPath, "drawing.jis.png");

		const exported = await mcp.callTool("export_image", { output: imagePath });

		expect(exported.text).toMatch(
			/^wrote .*drawing\.jis\.png \(PNG, \d+ bytes\), carrying the diagram; /,
		);
		const exportedDoc = await readEmbeddedDoc(imagePath);
		expect(exportedDoc.root).toEqual(singleRectDoc().root);
		// Drawn, not a placeholder of a pixel: the rectangle and the margin
		const exportedWidth = readPngWidth(await readFile(imagePath));
		expect(exportedWidth).toBeGreaterThan(120);

		const added = await mcp.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 400, y: 40, text: "added" }],
		});

		expect(added.text).not.toContain("error:");
		expect(JSON.stringify(await readEmbeddedDoc(imagePath))).toContain(
			'"added"',
		);
		expect(readPngWidth(await readFile(imagePath))).toBeGreaterThan(
			exportedWidth,
		);
		// The file on display is the .jis.json still, untouched
		expect(JSON.parse(await readFile(canvasPath, "utf8"))).toEqual(
			singleRectDoc(),
		);
	});

	test("is created by open_canvas when missing, as an empty canvas the document tools then edit", async ({
		mcp,
		workspace,
	}) => {
		const imagePath = join(workspace.dirPath, "new.jis.png");

		const opened = await mcp.callTool("open_canvas", {
			path: imagePath,
			headless: true,
		});

		expect(opened.text).toMatch(/^created and opened new\.jis\.png in /);
		expect(await readEmbeddedDoc(imagePath)).toEqual({ version: 1, root: [] });

		const added = await mcp.callTool("add_objects", {
			path: imagePath,
			objects: [{ type: "rect", x: 40, y: 40, text: "added" }],
		});

		expect(added.text).not.toContain("error:");
		expect(JSON.stringify(await readEmbeddedDoc(imagePath))).toContain(
			'"added"',
		);
	});
});
