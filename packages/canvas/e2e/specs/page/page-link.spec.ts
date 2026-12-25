import type { Page } from "@playwright/test";

import { buildPageText } from "./buildPageText";
import {
	pageFrame,
	pageKindPicker,
	pageText,
	pageTextMenu,
	readCommittedParagraphs,
	readCommittedTexts,
	readSelectedText,
	readShownTexts,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { flushFrames } from "../../support/cdpTouch";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { openHarness } from "../../support/openHarness";

/** The link of the selected text, typed into the field of the menu over it. */

const URL = "https://example.com/";

const field = (page: Page) => page.getByTestId("link-field");
const stretch = (page: Page) => page.locator("[data-link-stretch]");

const openPage = async (
	page: Page,
	...blocks: Parameters<typeof buildPageText>[0]
) => {
	await openHarness(page, { docText: buildPageText(blocks) });
	await expect(pageText(page)).toBeFocused();
};

/** Opens the field for "two" of "one two three". */
const openFieldForTwo = async (page: Page) => {
	await openPage(page, { text: "one two three" }, { text: "last" });
	await selectText(page, [0, 4], [0, 7]);
	await page.keyboard.press("Control+k");
	await expect(field(page)).toBeFocused();
};

test.describe("page: a link", () => {
	test("is typed with the words still seen selected, and given by Enter", async ({
		page,
	}) => {
		await openFieldForTwo(page);
		await expect(stretch(page)).toHaveText("two");
		expect(
			await stretch(page).evaluate(
				(element) => getComputedStyle(element).backgroundColor,
			),
		).not.toBe("rgba(0, 0, 0, 0)");
		await page.keyboard.type(URL);
		await page.keyboard.press("Enter");
		await expect(field(page)).toHaveCount(0);
		await expect(stretch(page)).toHaveCount(0);
		expect((await readCommittedParagraphs(page))[0]).toEqual({
			text: [{ text: "one " }, { text: "two", link: URL }, { text: " three" }],
		});
		await expect(pageText(page)).toBeFocused();
		expect(await readSelectedText(page)).toBe("two");
	});

	test("is left as it was by Escape, the words still selected", async ({
		page,
	}) => {
		await openFieldForTwo(page);
		await page.keyboard.type(URL);
		await page.keyboard.press("Escape");
		await expect(field(page)).toHaveCount(0);
		expect(await readCommittedTexts(page)).toEqual([]);
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("2");
		expect((await readShownTexts(page))[0]).toBe("one 2 three");
	});

	test("refuses what is no address, and keeps the field", async ({ page }) => {
		await openFieldForTwo(page);
		await page.keyboard.type("no address");
		await page.keyboard.press("Enter");
		await expect(field(page)).toBeFocused();
		await expect(field(page)).toHaveAttribute("aria-invalid", "true");
		expect(await readCommittedTexts(page)).toEqual([]);
	});

	test("is found whole from a caret in it or at an end, and opens nothing elsewhere", async ({
		page,
	}) => {
		await openPage(page, {
			text: [{ text: "one " }, { text: "two", link: URL }, { text: " three" }],
		});
		await selectText(page, [0, 2]);
		await page.keyboard.press("Control+k");
		await flushFrames(page);
		await expect(field(page)).toHaveCount(0);
		await expect(pageText(page)).toBeFocused();
		for (const offset of [4, 5, 7]) {
			await selectText(page, [0, offset]);
			await page.keyboard.press("Control+k");
			await expect(field(page)).toBeFocused();
			await expect(field(page)).toHaveValue(URL);
			await expect(stretch(page)).toHaveText("two");
			await page.keyboard.press("Escape");
		}
		await page.keyboard.press("Control+k");
		await page.getByRole("button", { name: "Remove link" }).click();
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "one two three" },
		]);
		await expect(pageText(page)).toBeFocused();
	});

	test("opens by its button too, which closes it again", async ({ page }) => {
		await openPage(page, { text: "one" });
		await page.keyboard.press("Control+a");
		const button = pageTextMenu(page).getByTitle("Link").first();
		await button.click();
		await expect(field(page)).toBeVisible();
		await button.click();
		await expect(field(page)).toHaveCount(0);
		await expect(pageText(page)).toBeFocused();
	});
});

test.describe("page: a link typed and left by a press outside", () => {
	const linkedRun = { text: "two", link: URL };

	test("on the text is given, and the caret goes there", async ({ page }) => {
		await openFieldForTwo(page);
		await page.keyboard.type("example.com/");
		await pageText(page).locator("> *").nth(1).click();
		await expect(field(page)).toHaveCount(0);
		expect((await readCommittedParagraphs(page))[0]).toEqual({
			text: [{ text: "one " }, linkedRun, { text: " three" }],
		});
		await expect(pageText(page)).toBeFocused();
		expect(await readSelectedText(page)).toBe("");
	});

	for (const [control, press] of [
		["the kinds", (page: Page) => pageKindPicker(page).click()],
		[
			"the highlights",
			(page: Page) =>
				pageTextMenu(page).getByTitle("Highlight").first().click(),
		],
	] as const) {
		test(`on ${control} is given, and they open`, async ({ page }) => {
			await openFieldForTwo(page);
			await page.keyboard.type("example.com/");
			await press(page);
			await expect(field(page)).toHaveCount(0);
			await expect(page.locator('[data-action="panel"]')).toBeVisible();
			expect((await readCommittedParagraphs(page))[0]).toEqual({
				text: [{ text: "one " }, linkedRun, { text: " three" }],
			});
			await expect(pageText(page)).toBeFocused();
			expect(await readSelectedText(page)).toBe("two");
		});
	}

	test("on Bold is given along with the bold", async ({ page }) => {
		await openFieldForTwo(page);
		await page.keyboard.type("example.com/");
		await pageTextMenu(page).getByTitle("Bold").first().click();
		expect((await readCommittedParagraphs(page))[0]).toEqual({
			text: [
				{ text: "one " },
				{ ...linkedRun, fontWeight: "bold" },
				{ text: " three" },
			],
		});
	});

	test("is dropped where it makes no address", async ({ page }) => {
		await openFieldForTwo(page);
		await page.keyboard.type("no address");
		await pageText(page).locator("> *").nth(1).click();
		await expect(field(page)).toHaveCount(0);
		expect(await readCommittedTexts(page)).toEqual([]);
	});
});

test("page: the key for a link changes nothing under a hidden toolbar", async ({
	page,
}) => {
	await openHarness(page, {
		docText: buildPageText([
			{ text: [{ text: "one " }, { text: "two", link: URL }] },
		]),
		isToolbarHidden: true,
	});
	await expect(pageText(page)).toBeFocused();
	await selectText(page, [0, 5]);
	await page.keyboard.press("Control+k");
	await flushFrames(page);
	expect(await readSelectedText(page)).toBe("");
	await page.keyboard.type("x");
	expect(await readShownTexts(page)).toEqual(["one txwo"]);
});

test.describe("page: a link being typed while the file changes elsewhere", () => {
	test("goes on through words put directly before, and lands on its own alone", async ({
		page,
	}) => {
		await openFieldForTwo(page);
		await page.keyboard.type("https://example");
		await loadHarnessDoc(
			page,
			buildPageText([{ text: "one new two three" }, { text: "changed" }]),
		);
		await expect
			.poll(() => readShownTexts(page))
			.toEqual(["one new two three", "changed"]);
		await expect(stretch(page)).toHaveText("two");
		await expect(field(page)).toBeFocused();
		await page.keyboard.type(".com/");
		await page.keyboard.press("Enter");
		expect((await readCommittedParagraphs(page))[0]).toEqual({
			text: [
				{ text: "one new " },
				{ text: "two", link: URL },
				{ text: " three" },
			],
		});
	});

	for (const [what, block] of [
		["its words are cut", { text: "one t three" }],
		["its words are gone", { text: "one three" }],
		["its paragraph turns to code", { kind: "code", text: "one two three" }],
	] as const) {
		test(`is dropped when ${what}, the rest of it written nowhere`, async ({
			page,
		}) => {
			await openFieldForTwo(page);
			await page.keyboard.type("https://example.com");
			await loadHarnessDoc(page, buildPageText([block, { text: "last" }]));
			await expect(field(page)).toHaveCount(0);
			await expect(pageFrame(page)).toBeFocused();
			await page.keyboard.type("/path");
			await flushFrames(page);
			expect(await readCommittedTexts(page)).toEqual([]);
			expect(await readShownTexts(page)).toEqual([block.text, "last"]);
			await expect(stretch(page)).toHaveCount(0);
		});
	}
});
