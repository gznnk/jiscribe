import type { Locator, Page } from "@playwright/test";

import { buildLongPageText, buildPageText } from "./buildPageText";
import {
	type HandleWindow,
	pageFrame,
	pageScroller,
	pageText,
	readCommittedTexts,
	readShownTexts,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { openHarness, readHarnessReports } from "../../support/openHarness";

/** Where the keyboard is, and what is selected without it. */

const addHostButton = (page: Page) =>
	page.evaluate(() => {
		for (const place of ["prepend", "append"] as const) {
			const button = document.createElement("button");
			button.textContent = place;
			document.body[place](button);
		}
	});

/** Presses the key until the element has the focus, which the text never gets on the way. */
const tabUntilFocused = async (
	page: Page,
	key: "Tab" | "Shift+Tab",
	target: Locator,
) => {
	await expect(async () => {
		await page.keyboard.press(key);
		await expect(pageText(page)).not.toBeFocused();
		await expect(target).toBeFocused({ timeout: 50 });
	}).toPass({ intervals: [0], timeout: 5000 });
};

test.describe("page: the keyboard", () => {
	test("goes from the text to the frame and into it again, the Tab key past it by the pills", async ({
		page,
	}) => {
		await openHarness(page, { docText: buildPageText([{ text: "one" }]) });
		await addHostButton(page);
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(pageText(page)).toBeFocused();

		await page.keyboard.press("Escape");
		await expect(pageFrame(page)).toBeFocused();
		// Through the pills, and out.
		await page.keyboard.press("Tab");
		await expect(pageFrame(page).locator(":focus")).toHaveCount(1);
		const appended = page.getByRole("button", { name: "append" });
		await tabUntilFocused(page, "Tab", appended);
		await tabUntilFocused(page, "Shift+Tab", pageFrame(page));
		await page.keyboard.press("x");
		await page.keyboard.press("Enter");
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("y");
		expect(await readCommittedTexts(page)).toEqual([["yone"]]);
	});

	test("opened scrolled down, writes at the start of the first paragraph in sight", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildLongPageText(),
			initialConfig: { viewport: { minX: 0, minY: 1000, zoom: 1 } },
		});
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("x");
		expect(await pageScroller(page).evaluate((el) => el.scrollTop)).toBe(1000);
		const [topBefore, topWritten] = await pageScroller(page).evaluate((el) => {
			const blocks = [
				...el.querySelectorAll<HTMLElement>("[data-paragraph-kind]"),
			];
			const written = blocks.findIndex(({ innerText }) =>
				innerText.startsWith("x"),
			);
			return [written - 1, written].map(
				(index) =>
					blocks[index].getBoundingClientRect().top -
					el.getBoundingClientRect().top,
			);
		});
		expect(topBefore).toBeLessThan(0);
		expect(topWritten).toBeGreaterThanOrEqual(0);
	});

	test("comes back to the words selected after a notice is closed", async ({
		page,
	}) => {
		await openHarness(page, { docText: buildPageText([{ text: "one two" }]) });
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.press("Control+Shift+ArrowRight");
		await page.evaluate(() => {
			(window as unknown as HandleWindow).__canvasHandle.notices.show({
				id: "notice",
				message: "saved",
				lifetime: "untilDismissed",
			});
		});
		await page.getByRole("button", { name: /close|dismiss/i }).click();
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("x");
		expect((await readShownTexts(page))[0]).toMatch(/^x ?two$/);
	});
});

test.describe("page: blocks selected", () => {
	const select = (page: Page, ids: string[]) =>
		page.evaluate(
			(blockIds) =>
				(window as unknown as HandleWindow).__canvasHandle.selection.select(
					blockIds,
				),
			ids,
		);
	const readOutlined = (page: Page) =>
		pageText(page)
			.locator("> *")
			.evaluateAll((elements) =>
				elements.map(
					(element) => getComputedStyle(element).outlineStyle === "solid",
				),
			);

	test("by the handle are outlined until the next change, the caret staying", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([{ text: "a" }, { text: "b" }, { text: "c" }]),
		});
		await expect(pageText(page)).toBeFocused();
		expect(await select(page, ["p2", "p1", "gone"])).toEqual({
			selectedIds: ["p1", "p2"],
			ignoredIds: ["gone"],
		});
		expect(await readOutlined(page)).toEqual([false, true, true]);
		await page.keyboard.type("x");
		expect(await readShownTexts(page)).toEqual(["xa", "b", "c"]);
		expect(await readOutlined(page)).toEqual([false, false, false]);
		expect((await readHarnessReports(page)).selections).toEqual([
			["p1", "p2"],
			[],
		]);
	});

	test("by the text dragged over are told to the host", async ({ page }) => {
		await openHarness(page, {
			docText: buildPageText([{ text: "a" }, { text: "b" }, { text: "c" }]),
		});
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.press("Shift+ArrowDown");
		await page.keyboard.press("ArrowRight");
		await expect
			.poll(async () => (await readHarnessReports(page)).selections)
			.toEqual([["p0", "p1"], []]);
	});

	test("one of a type it does not know takes in no text from no key, and is cut alone", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([{ type: "firstChart" }, { type: "futureChart" }]),
		});
		const secondBlock = page.locator('[data-unknown-type="futureChart"]');
		await secondBlock.click();
		await expect.poll(() => readOutlined(page)).toEqual([false, true]);
		await page.keyboard.insertText("😀");
		expect(await readShownTexts(page)).toEqual(["firstChart", "futureChart"]);
		expect(await readCommittedTexts(page)).toEqual([]);
		await page.keyboard.press("Control+x");
		expect(await readCommittedTexts(page)).toEqual([["firstChart"]]);
	});

	test("one of a type it does not know: pressed, passed over by letters, deleted and undone", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([{ text: "a" }, { type: "futureChart" }]),
		});
		await page.locator("[data-unknown-type]").click();
		await expect.poll(() => readOutlined(page)).toEqual([false, true]);
		await page.keyboard.type("xy");
		// As from an emoji panel or by dictation.
		await page.keyboard.insertText("😀");
		expect(await readCommittedTexts(page)).toEqual([]);
		await expect.poll(() => readOutlined(page)).toEqual([false, true]);
		await page.keyboard.press("Enter");
		await page.keyboard.type("b");
		expect(await readShownTexts(page)).toEqual(["a", "futureChart", "b"]);
		await page.keyboard.press("Backspace");
		await page.keyboard.press("Backspace");
		await expect.poll(() => readOutlined(page)).toEqual([false, true, false]);
		await page.keyboard.press("Backspace");
		expect(await readShownTexts(page)).toEqual(["a", ""]);
		await page.keyboard.press("Control+z");
		expect(await readShownTexts(page)).toEqual(["a", "futureChart", ""]);
	});
});
