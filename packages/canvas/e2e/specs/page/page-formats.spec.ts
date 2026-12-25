import type { ParagraphDoc } from "@jiscribe/doc";
import type { Page } from "@playwright/test";

import { buildPageText } from "./buildPageText";
import {
	ImeDriver,
	pageKindPicker,
	pageText,
	pageTextMenu,
	readCommittedParagraphs,
	readCommittedTexts,
	readShownTexts,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { flushFrames } from "../../support/cdpTouch";
import { openHarness, readHarnessReports } from "../../support/openHarness";

/**
 * Kinds, levels and styles given by hand: by keys, by symbols and by the pills and the
 * menu over the text. What each does to every kind of paragraph is
 * controllers/page/editor/commands/__tests__/pageFormatCommands.test.ts.
 */

const openPage = async (
	page: Page,
	...blocks: (string | { type: string } | Partial<ParagraphDoc>)[]
) => {
	await openHarness(page, {
		docText: buildPageText(
			blocks.map((block) =>
				typeof block === "string" ? { text: block } : block,
			),
		),
	});
	await expect(pageText(page)).toBeFocused();
};

test.describe("page: the kind of a paragraph", () => {
	test("is picked for every paragraph the selection touches", async ({
		page,
	}) => {
		await openPage(page, "one", { type: "futureChart" }, "two", "three");
		await selectText(page, [0, 1], [2, 1]);
		await pageKindPicker(page).click();
		await page.getByRole("button", { name: "Bulleted list" }).click();
		expect(
			(await readCommittedParagraphs(page)).map(({ kind }) => kind),
		).toEqual(["bullet", undefined, "bullet", undefined]);
		await expect(pageKindPicker(page)).toHaveText("Bulleted list");
		// The selection is where it was.
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("x");
		expect(await readShownTexts(page)).toEqual(["oxwo", "three"]);
	});

	test("goes a level in and out by Tab, and into the next item by Enter", async ({
		page,
	}) => {
		await openPage(
			page,
			{ kind: "bullet", text: "a" },
			{ kind: "bullet", text: "b" },
		);
		await selectText(page, [1, 1]);
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Enter");
		await page.keyboard.type("c");
		const readLevels = async () =>
			(await readCommittedParagraphs(page)).map(
				({ listLevel = 0 }) => listLevel,
			);
		expect(await readLevels()).toEqual([0, 1, 1]);
		await page.keyboard.press("Shift+Tab");
		expect(await readLevels()).toEqual([0, 1, 0]);
		await expect(pageText(page)).toBeFocused();
	});

	for (const [symbol, kind, name] of [
		["##", "heading2", "Heading 2"],
		["1.", "numbered", "Numbered list"],
		["```", "code", "Code"],
	] as const) {
		test(`comes from ${symbol} and a space, which one undo gives back`, async ({
			page,
		}) => {
			await openPage(page, "text");
			await page.keyboard.type(`${symbol} `);
			await expect(pageKindPicker(page)).toHaveText(name);
			expect(await readShownTexts(page)).toEqual(["text"]);
			await page.keyboard.type("x");
			expect(await readCommittedParagraphs(page)).toEqual([
				{ kind, text: "xtext" },
			]);
			await page.keyboard.press("Control+z");
			await page.keyboard.press("Control+z");
			expect(await readShownTexts(page)).toEqual([`${symbol} text`]);
			await expect(pageKindPicker(page)).toHaveText("Body");
			await page.keyboard.type("y");
			expect(await readShownTexts(page)).toEqual([`${symbol} ytext`]);
		});
	}

	test("comes from a symbol put in without a key", async ({ page }) => {
		await openPage(page, "");
		await page.keyboard.insertText("> ");
		await expect(pageKindPicker(page)).toHaveText("Quote");
		expect(await readCommittedParagraphs(page)).toEqual([{ kind: "quote" }]);
	});

	test("comes from a symbol composed, full width", async ({ page }) => {
		await openPage(page, "");
		const ime = await ImeDriver.create(page);
		await ime.compose("＃");
		await ime.confirm("＃");
		await ime.compose("\u3000");
		expect(await readShownTexts(page)).toEqual(["＃\u3000"]);
		await ime.confirm("\u3000");
		await expect(pageKindPicker(page)).toHaveText("Heading 1");
		// The next word goes to the heading.
		await ime.compose("題");
		await ime.confirm("題");
		expect(await readCommittedParagraphs(page)).toEqual([
			{ kind: "heading1", text: "題" },
		]);
		const { commitInfos } = await readHarnessReports(page);
		expect(commitInfos[2].undoStepKey).toBeNull();
	});
});

test.describe("page: the style of the text", () => {
	const BOLD = { text: "bold", fontWeight: "bold" };

	test("partly bold comes out all bold, then all plain", async ({ page }) => {
		await openPage(page, { text: [{ text: "one " }, BOLD] }, "two");
		await selectText(page, [0, 0], [1, 3]);
		const bold = pageTextMenu(page).getByTitle("Bold").first();
		await expect(bold).toHaveAttribute("aria-pressed", "false");
		await bold.click();
		await expect(bold).toHaveAttribute("aria-pressed", "true");
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: [{ text: "one bold", fontWeight: "bold" }] },
			{ text: [{ text: "two", fontWeight: "bold" }] },
		]);
		await page.keyboard.press("Control+b");
		await expect(bold).toHaveAttribute("aria-pressed", "false");
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: "one bold" },
			{ text: "two" },
		]);
	});

	test("is each key's, and undone in one step each", async ({ page }) => {
		await openPage(page, "one");
		await selectText(page, [0, 0], [0, 3]);
		for (const key of ["i", "Shift+x", "e", "Shift+h"]) {
			await page.keyboard.press(`Control+${key}`);
		}
		expect(await readCommittedParagraphs(page)).toEqual([
			{
				text: [
					{
						text: "one",
						fontStyle: "italic",
						textDecoration: "line-through",
						code: true,
						highlight: "#eab30880",
					},
				],
			},
		]);
		await page.keyboard.press("Control+z");
		await page.keyboard.press("Control+z");
		expect(await readCommittedParagraphs(page)).toEqual([
			{
				text: [
					{ text: "one", fontStyle: "italic", textDecoration: "line-through" },
				],
			},
		]);
	});

	test("bold for the next letters is taken back by a second press, and ended at the end of bold text", async ({
		page,
	}) => {
		await openPage(page, "a", { text: [BOLD] });
		await selectText(page, [0, 1]);
		await page.keyboard.press("Control+b");
		await page.keyboard.press("Control+b");
		await page.keyboard.type("b");
		await page.keyboard.press("Control+b");
		await page.keyboard.type("c");
		await selectText(page, [1, 4]);
		await page.keyboard.press("Control+b");
		await page.keyboard.type("x");
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: [{ text: "ab" }, { text: "c", fontWeight: "bold" }] },
			{ text: [BOLD, { text: "x" }] },
		]);
	});

	test("bold is kept by a composition", async ({ page }) => {
		await openPage(page, "a");
		await selectText(page, [0, 1]);
		await page.keyboard.press("Control+b");
		const ime = await ImeDriver.create(page);
		await ime.compose("日");
		await ime.confirm("日本");
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: [{ text: "a" }, { text: "日本", fontWeight: "bold" }] },
		]);
	});

	test("bold comes off a heading, and stays off", async ({ page }) => {
		await openPage(page, { kind: "heading1", text: "one" });
		await selectText(page, [0, 0], [0, 3]);
		const readWeight = () =>
			pageText(page)
				.getByText("one")
				.evaluate((element) => Number(getComputedStyle(element).fontWeight));
		expect(await readWeight()).toBeGreaterThanOrEqual(600);
		await page.keyboard.press("Control+b");
		expect(await readWeight()).toBe(400);
		expect(await readCommittedParagraphs(page)).toEqual([
			{ kind: "heading1", text: [{ text: "one", fontWeight: "normal" }] },
		]);
	});

	test("the keys do nothing in code, where the browser's own does nothing either", async ({
		page,
	}) => {
		await openPage(page, { kind: "code", text: "one" }, "two");
		for (const [anchor, head] of [
			[
				[0, 0],
				[0, 3],
			],
			[
				[0, 1],
				[0, 1],
			],
		] as [[number, number], [number, number]][]) {
			await selectText(page, anchor, head);
			for (const key of ["b", "i", "u", "Shift+h", "k"]) {
				await page.keyboard.press(`Control+${key}`);
			}
			await expect(pageTextMenu(page)).toHaveCount(0);
		}
		await selectText(page, [1, 0], [1, 3]);
		await page.keyboard.press("Control+u");
		await flushFrames(page);
		expect(await readCommittedTexts(page)).toEqual([]);
		expect(await pageText(page).locator("b, i, u").count()).toBe(0);
	});

	test("takes a color, and the automatic one by none written", async ({
		page,
	}) => {
		await openPage(page, "one two");
		await selectText(page, [0, 0], [0, 3]);
		const menu = pageTextMenu(page);
		await menu.locator('[data-action="toggle:textColor"]').click();
		await expect(menu.locator('[aria-current="true"]')).toHaveAttribute(
			"title",
			"Automatic",
		);
		await menu.locator('[data-action="set:fontColor:#3b82f6"]').click();
		// Choosing closes the colors, and not the menu.
		await expect(menu.locator("[aria-current]")).toHaveCount(0);
		await expect(menu).toBeVisible();
		expect(await readCommittedParagraphs(page)).toEqual([
			{ text: [{ text: "one", fontColor: "#3b82f6" }, { text: " two" }] },
		]);
		await menu.locator('[data-action="toggle:textColor"]').click();
		await expect(menu.locator('[aria-current="true"]')).toHaveAttribute(
			"title",
			"Blue",
		);
		await menu.getByTitle("Automatic").click();
		expect(await readCommittedParagraphs(page)).toEqual([{ text: "one two" }]);
	});

	test("takes a highlight, whose color the key puts on from then on", async ({
		page,
	}) => {
		await openPage(page, "one two");
		await selectText(page, [0, 0], [0, 3]);
		const menu = pageTextMenu(page);
		await menu.locator('[data-action="toggle:highlight"]').click();
		await menu.getByTitle("Blue").click();
		await selectText(page, [0, 4], [0, 7]);
		await page.keyboard.press("Control+Shift+h");
		expect(await readCommittedParagraphs(page)).toEqual([
			{
				text: [
					{ text: "one", highlight: "#3b82f680" },
					{ text: " " },
					{ text: "two", highlight: "#3b82f680" },
				],
			},
		]);
	});
});

test("page: the numbers of the headings go on and off, each one step", async ({
	page,
}) => {
	await openPage(page, { kind: "heading1", text: "one" });
	const toggle = page.locator('[data-action="command:toggleHeadingNumbers"]');
	const readNumber = () =>
		pageText(page)
			.locator("> *")
			.first()
			.evaluate((element) => getComputedStyle(element, "::before").content);
	const plainNumber = await readNumber();
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	expect(await readNumber()).toContain("1");
	await page.keyboard.press("Control+z");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	expect(await readNumber()).toBe(plainNumber);
	expect((await readHarnessReports(page)).commitInfos).toEqual([
		{ undoStepKey: null },
		{ undoStepKey: null },
	]);
});
