import type { Page } from "@playwright/test";

import { buildLongPageText, buildPageText } from "./buildPageText";
import {
	ImeDriver,
	pageFrame,
	pageScroller,
	pageText,
	pageTextMenu,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { flushFrames } from "../../support/cdpTouch";
import { openHarness } from "../../support/openHarness";

/** When the menu over the selected text is there, and where. */

/** Where the menu stands, what is selected and the frame, all in the window's px. */
const readPlaces = async (page: Page) => {
	await flushFrames(page);
	const [menu, frame] = await Promise.all([
		pageTextMenu(page).boundingBox(),
		pageFrame(page).boundingBox(),
	]);
	const lines = await page.evaluate(() =>
		[...getSelection()!.getRangeAt(0).getClientRects()]
			.filter(({ width }) => width > 0)
			.map(({ left, right, top, bottom }) => ({ left, right, top, bottom })),
	);
	return { menu: menu!, frame: frame!, first: lines[0], last: lines.at(-1)! };
};

const pillBottom = async (page: Page) => {
	const box = (await page.getByTestId("toolbar-pill:start").boundingBox())!;
	return box.y + box.height;
};

const openLongPage = async (page: Page, minY = 0) => {
	await openHarness(page, {
		docText: buildLongPageText(),
		initialConfig: { viewport: { minX: 0, minY, zoom: 1 } },
	});
	await expect(pageText(page)).toBeFocused();
};

test.describe("page: the menu over the text stands", () => {
	test("8 px above the middle of what is selected of the first line", async ({
		page,
	}) => {
		await openLongPage(page);
		await selectText(page, [8, 2], [9, 3]);
		const { menu, first } = await readPlaces(page);
		expect(menu.y + menu.height).toBeCloseTo(first.top - 8, 0);
		expect(menu.x + menu.width / 2).toBeCloseTo(
			(first.left + first.right) / 2,
			0,
		);
	});

	test("below the last line where there is no room above", async ({ page }) => {
		await openLongPage(page, 1000);
		const topIndex = await pageScroller(page).evaluate((scroller) => {
			const blocks = [...scroller.querySelectorAll("[data-paragraph-kind]")];
			return blocks.findIndex(
				(block) =>
					block.getBoundingClientRect().top >=
					scroller.getBoundingClientRect().top + 60,
			);
		});
		await selectText(page, [topIndex, 0], [topIndex + 1, 4]);
		const { menu, last } = await readPlaces(page);
		expect(menu.y).toBeCloseTo(last.bottom + 8, 0);
	});

	test("8 px from the sides of a narrow window", async ({ page }) => {
		await page.setViewportSize({ width: 420, height: 700 });
		await openHarness(page, {
			docText: buildPageText([
				{ text: "a" },
				{ text: "a" },
				{ text: "a" },
				{ text: "words ".repeat(40) },
			]),
		});
		await expect(pageText(page)).toBeFocused();
		await selectText(page, [3, 0], [3, 2]);
		const { menu, frame } = await readPlaces(page);
		expect(menu.x).toBeCloseTo(frame.x + 8, 0);
	});

	test("over the text while the page scrolls, and is not moved", async ({
		page,
	}) => {
		await openLongPage(page, 600);
		await selectText(page, [30, 0], [30, 4]);
		const before = await readPlaces(page);
		await pageScroller(page).evaluate((element) => {
			element.scrollTop += 90;
		});
		const after = await readPlaces(page);
		expect(before.first.top - after.first.top).toBeCloseTo(90, 0);
		expect(before.menu.y - after.menu.y).toBeCloseTo(90, 0);
	});

	test("under the pills for a selection longer than the window", async ({
		page,
	}) => {
		await openLongPage(page, 600);
		await page.keyboard.press("Control+a");
		await pageScroller(page).evaluate((element) => {
			element.scrollTop = 600;
		});
		await pageTextMenu(page).waitFor();
		// Placed anew when one of its menus opens.
		await page.keyboard.press("Control+k");
		await expect(page.getByTestId("link-field")).toBeFocused();
		const { menu } = await readPlaces(page);
		expect(menu.y).toBeCloseTo((await pillBottom(page)) + 8, 0);
	});

	test("where the link field is seen, the selected words scrolled out of sight", async ({
		page,
	}) => {
		await openLongPage(page);
		await selectText(page, [8, 0], [8, 4]);
		await pageScroller(page).evaluate((element) => {
			element.scrollTop = 1500;
		});
		await expect(pageTextMenu(page)).not.toBeInViewport();
		await page.keyboard.press("Control+k");
		await expect(page.getByTestId("link-field")).toBeInViewport();
		const { menu } = await readPlaces(page);
		expect(menu.y).toBeCloseTo((await pillBottom(page)) + 8, 0);
		expect(await pageScroller(page).evaluate((el) => el.scrollTop)).toBe(1500);
	});

	test("over the words again when the window's width is another", async ({
		page,
	}) => {
		await openLongPage(page);
		await selectText(page, [8, 0], [8, 4]);
		await readPlaces(page);
		await page.setViewportSize({ width: 1000, height: 600 });
		await expect
			.poll(async () => {
				const { menu, first } = await readPlaces(page);
				return Math.abs(
					menu.x + menu.width / 2 - (first.left + first.right) / 2,
				);
			})
			.toBeLessThan(1);
	});
});

test.describe("page: the menu over the text is there", () => {
	test("once the pointer that selects is let go", async ({ page }) => {
		await openHarness(page, {
			docText: buildPageText([
				{ text: "a" },
				{ text: "a" },
				{ text: "some words" },
			]),
		});
		const { x, y, height } = (await pageText(page)
			.locator("> *")
			.last()
			.boundingBox())!;
		await page.mouse.move(x + 2, y + height / 2);
		await page.mouse.down();
		await page.mouse.move(x + 60, y + height / 2, { steps: 4 });
		await flushFrames(page);
		await expect(pageTextMenu(page)).toHaveCount(0);
		await page.mouse.up();
		await expect(pageTextMenu(page)).toBeVisible();
		// Another button opens the browser's own menu, over the selection as it is.
		await page.mouse.move(x + 30, y + height / 2);
		await page.mouse.down({ button: "right" });
		await flushFrames(page);
		await expect(pageTextMenu(page)).toBeVisible();
		await page.mouse.up({ button: "right" });
	});

	test("not for a caret, code, a line break or an unknown block, nor while a word is composed", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([
				{ text: "a\nb" },
				{ kind: "code", text: "code" },
				{ type: "futureChart" },
			]),
		});
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.press("Shift+ArrowRight");
		await expect(pageTextMenu(page)).toBeVisible();
		for (const select of [
			() => selectText(page, [0, 1]),
			() => selectText(page, [1, 0], [1, 4]),
			() => page.locator("[data-unknown-type]").click(),
		]) {
			await select();
			await expect(pageTextMenu(page)).toHaveCount(0);
		}
		await selectText(page, [0, 0], [0, 1]);
		await expect(pageTextMenu(page)).toBeVisible();
		const ime = await ImeDriver.create(page);
		await ime.compose("に");
		await expect(pageTextMenu(page)).toHaveCount(0);
		await ime.confirm("に");
	});

	test("while the text has the focus, and none of it on a page only read", async ({
		page,
	}) => {
		const docText = buildPageText([{ text: "one" }]);
		await openHarness(page, { docText });
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.press("Control+a");
		await expect(pageTextMenu(page)).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(pageFrame(page)).toBeFocused();
		await expect(pageTextMenu(page)).toHaveCount(0);
		await openHarness(page, { docText }, "?viewOnly");
		await page.getByText("one").dblclick();
		await flushFrames(page);
		await expect(pageTextMenu(page)).toHaveCount(0);
		await expect(page.getByTestId("toolbar-pill:start")).toHaveCount(0);
	});

	test("with one of its menus open at a time, closed by Escape and by a press beside it", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([{ text: "a" }, { text: "a" }, { text: "one" }]),
		});
		await selectText(page, [2, 0], [2, 3]);
		const menu = pageTextMenu(page);
		const [highlight, color] = ["highlight", "textColor"].map((id) =>
			menu.locator(`[data-action="toggle:${id}"]`),
		);
		const highlights = menu.locator('[data-action^="set:highlight"]');
		const colors = menu.locator('[data-action^="set:fontColor"]');
		await highlight.click();
		await expect(highlights).not.toHaveCount(0);
		await color.click();
		await expect(highlights).toHaveCount(0);
		await expect(colors).not.toHaveCount(0);
		await color.click();
		await expect(colors).toHaveCount(0);
		await color.click();
		await page.keyboard.press("Escape");
		await expect(colors).toHaveCount(0);
		await expect(pageText(page)).toBeFocused();
		await expect(menu).toBeVisible();
		await color.click();
		await pageText(page).locator("> *").first().click();
		await expect(colors).toHaveCount(0);
		await expect(menu).toHaveCount(0);
	});
});
