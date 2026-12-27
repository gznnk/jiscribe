import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { dropFiles } from "@jiscribe/canvas/testing";

import { singleRectDoc } from "../support/canvasDocs";
import { expect, expectNoViewerError, test } from "../support/fixtures";
import { ONE_PIXEL_PNG } from "../support/pngFixtures";

/** Where on the canvas the tests drop, away from the rect the document holds */
const DROP_POINT = { x: 700, y: 400 };

test("names an image dropped from a folder beside the diagram by its path", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await mkdir(join(workspace.dirPath, "images"));
	const imagePath = join(workspace.dirPath, "images", "dot.png");
	await writeFile(imagePath, ONE_PIXEL_PNG);
	await openInViewer(filePath);

	await dropFiles(page, [imagePath], canvas.toScreen(DROP_POINT));

	await expect
		.poll(async () => (await workspace.readDoc(filePath)).root.at(-1), {
			message: "the placed image reaches the file",
		})
		.toMatchObject({ type: "image", src: "images/dot.png", width: 1 });
	await expect(
		page.locator('image[data-image-src="images/dot.png"]'),
	).toHaveCount(1);
	await expectNoViewerError(page);
});

test("leaves the diagram as it was for an image from elsewhere, and says where to put it", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}, testInfo) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	const imagePath = testInfo.outputPath("dot.png");
	await writeFile(imagePath, ONE_PIXEL_PNG);
	await openInViewer(filePath);

	await dropFiles(page, [imagePath], canvas.toScreen(DROP_POINT));

	await expect(
		page.locator('[data-notice-id="imageDropNotInFolder"]'),
	).toBeVisible();
	expect((await workspace.readDoc(filePath)).root).toHaveLength(1);
});

test("keeps the page in place when a file that is no image is dropped on it", async ({
	page,
	canvas,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	const pdfPath = join(workspace.dirPath, "notes.pdf");
	await writeFile(pdfPath, "%PDF-1.4");
	await openInViewer(filePath);

	expect(
		await dropFiles(page, [pdfPath], canvas.toScreen(DROP_POINT)),
		"a drop nobody takes opens the file in the tab",
	).toBe(true);
	await expectNoViewerError(page);
});
