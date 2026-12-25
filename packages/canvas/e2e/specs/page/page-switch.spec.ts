import type { Page } from "@playwright/test";

import { buildLongPageText } from "./buildPageText";
import { expect, test } from "../../fixtures";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { openHarness, readHarnessReports } from "../../support/openHarness";
import { selectors } from "../../support/selectors";

/**
 * One mounted canvas whose file changes from a drawing to a page of text and back: what
 * the person had stays with them, and what belonged to the drawing goes with it.
 */

const PAGE_TEXT = buildLongPageText();
const DRAWING_TEXT = JSON.stringify({
	version: 1,
	root: [{ id: "box", type: "rect", x: 500, y: 300, width: 200, height: 120 }],
});

const canvasScreen = (page: Page) =>
	page.locator('[data-canvas-screen="file"]');
const pageScreen = (page: Page) => page.locator('[data-canvas-screen="page"]');
const pageScroller = (page: Page) =>
	page.getByRole("region", { name: "Document" });

const selectBox = async (page: Page): Promise<void> => {
	await page.locator('[data-id="box"]').first().click();
	await expect(page.locator("[data-kind=control]").first()).toBeVisible();
};

test.describe("page: a file changing its kind", () => {
	test("moves the keyboard to the screen in sight and drops the selection, told once", async ({
		page,
	}) => {
		await openHarness(page, { docText: DRAWING_TEXT });
		await selectBox(page);

		await loadHarnessDoc(page, PAGE_TEXT);
		await expect(pageScreen(page)).toBeVisible();
		await expect(canvasScreen(page)).toHaveCount(0);
		await expect(pageScroller(page)).toBeFocused();
		await page.keyboard.press("End");
		await expect
			.poll(() => pageScroller(page).evaluate(({ scrollTop }) => scrollTop))
			.toBeGreaterThan(500);
		expect((await readHarnessReports(page)).selections).toEqual([["box"], []]);

		await loadHarnessDoc(page, DRAWING_TEXT);
		await expect(pageScreen(page)).toHaveCount(0);
		await page.keyboard.press("Control+a");
		await expect(page.locator("[data-kind=control]").first()).toBeVisible();
		expect((await readHarnessReports(page)).selections).toEqual([
			["box"],
			[],
			["box"],
		]);
	});

	test("leaves the keyboard with a field of the host's", async ({ page }) => {
		await openHarness(page, { docText: PAGE_TEXT });
		await page.evaluate(() => {
			const hostField = document.createElement("input");
			hostField.dataset.testid = "host-field";
			document.body.prepend(hostField);
			hostField.focus();
		});
		await loadHarnessDoc(page, DRAWING_TEXT);
		await expect(canvasScreen(page)).toBeVisible();
		await expect(page.getByTestId("host-field")).toBeFocused();
		await loadHarnessDoc(page, PAGE_TEXT);
		await expect(pageScreen(page)).toBeVisible();
		await expect(page.getByTestId("host-field")).toBeFocused();
	});

	test("shows the sidebars again as they were left", async ({ page }) => {
		await openHarness(page, {
			docText: DRAWING_TEXT,
			initialConfig: {
				sidebars: {
					isExpanded: true,
					left: { isOpen: true },
					right: { isOpen: true },
				},
			},
		});
		const libraryPanel = page.locator(selectors.stencilLibraryPanel);
		const propertyPanel = page.locator(selectors.propertyPanel);
		await expect(libraryPanel).toBeVisible();
		await libraryPanel.locator('[data-action="close"]').click();
		await expect(libraryPanel).toHaveCount(0);

		await loadHarnessDoc(page, PAGE_TEXT);
		await expect(pageScreen(page)).toBeVisible();
		await expect(propertyPanel).toHaveCount(0);

		await loadHarnessDoc(page, DRAWING_TEXT);
		await expect(propertyPanel).toBeVisible();
		await expect(libraryPanel).toHaveCount(0);
	});

	test("saves nothing by changing its kind", async ({ page }) => {
		await openHarness(page, { docText: DRAWING_TEXT });
		await selectBox(page);
		// The canvas holds the save of a nudge back until the key is let go.
		await page.keyboard.down("ArrowRight");
		await loadHarnessDoc(page, PAGE_TEXT);
		await expect(pageScreen(page)).toBeVisible();
		await page.keyboard.up("ArrowRight");
		expect((await readHarnessReports(page)).commits).toEqual([]);
	});
});
