import { expect, test } from "../../fixtures";
import {
	DOC_WITH_CANVAS_FRAME_CENTER,
	loadDocWithCanvas,
} from "../../support/docWithCanvas";
import { selectors } from "../../support/selectors";

/**
 * Adding an image from the context menu of the empty canvas. The harness's picker
 * answers at once with `ok.png`, 1 by 1 px (see e2e/harness/main.tsx); an answer
 * that places nothing is useImagePick.test's.
 */

const MENU_POINT = { x: 500, y: 300 };

test.describe("image pick", () => {
	test("places the image chosen where the menu was opened, as one undo step", async ({
		canvas,
		page,
	}) => {
		await canvas.openContextMenu(MENU_POINT);
		await canvas.clickContextMenuItem("addImage");

		const image = page.locator('image[data-image-src="ok.png"]');
		await expect(image).toHaveCount(1);
		expect(await canvas.contextMenuVisible()).toBe(false);
		const savedDoc = await canvas.savedDoc();
		expect(savedDoc.root).toEqual([
			expect.objectContaining({
				type: "image",
				src: "ok.png",
				x: MENU_POINT.x - 0.5,
				y: MENU_POINT.y - 0.5,
				width: 1,
				height: 1,
				lockAspectRatio: true,
			}),
		]);
		expect(await canvas.selectedObjectIds()).toEqual([savedDoc.root[0].id]);

		// The focus is back on the canvas, so the shortcut reaches it
		await page.keyboard.press("Control+z");
		await expect(image).toHaveCount(0);
	});

	test("goes into the canvas object that is open", async ({ canvas, page }) => {
		await loadDocWithCanvas(page);
		await expect(canvas.objectById("frame")).toHaveCount(1);
		const frameCenter = canvas.toScreen(DOC_WITH_CANVAS_FRAME_CENTER);
		await page.mouse.dblclick(frameCenter.x, frameCenter.y);
		await expect(page.locator('[data-canvas-screen="opened"]')).toHaveCount(1);

		await canvas.openContextMenu(MENU_POINT);
		await canvas.clickContextMenuItem("addImage");

		await expect
			.poll(async () => (await canvas.savedDoc()).root)
			.toEqual([
				expect.objectContaining({
					id: "frame",
					doc: expect.objectContaining({
						root: [expect.objectContaining({ type: "image", src: "ok.png" })],
					}),
				}),
			]);
	});

	test("is not offered over a selection", async ({ canvas, page }) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });

		await canvas.openContextMenu({ x: 500, y: 260 });

		await expect(
			page.locator(selectors.contextMenuCallback("paste")),
		).toBeVisible();
		await expect(
			page.locator(selectors.contextMenuCallback("addImage")),
		).toHaveCount(0);
	});
});
