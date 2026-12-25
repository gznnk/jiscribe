import type { ParagraphDoc } from "@jiscribe/doc";
import { readPage } from "@jiscribe/doc";
import type { Page } from "@playwright/test";

import { buildPageText } from "./buildPageText";
import {
	ImeDriver,
	pageText,
	readCommittedTexts,
	readShownTexts,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { openHarness, readHarnessReports } from "../../support/openHarness";

/**
 * Writing on a page: letters, paragraphs split and joined, selections typed over, and
 * what the host is handed of it. What each key does to each kind of paragraph is
 * controllers/page/editor/commands/__tests__/pageCommands.test.ts.
 */

const openPage = async (
	page: Parameters<typeof openHarness>[0],
	...texts: (string | { type: string } | Partial<ParagraphDoc>)[]
) => {
	await openHarness(page, {
		docText: buildPageText(
			texts.map((text) => (typeof text === "string" ? { text } : text)),
		),
	});
	await expect(pageText(page)).toBeFocused();
};

test.describe("page: writing", () => {
	test("types with nothing clicked, and hands over every letter at once", async ({
		page,
	}) => {
		await openPage(page, "two");
		await page.keyboard.type("one ");
		expect(await readCommittedTexts(page)).toEqual([
			["otwo"],
			["ontwo"],
			["onetwo"],
			["one two"],
		]);
		const { commitInfos } = await readHarnessReports(page);
		expect(commitInfos[0].undoStepKey).not.toBeNull();
		expect(
			new Set(commitInfos.map(({ undoStepKey }) => undoStepKey)).size,
		).toBe(1);
	});

	test("splits and joins", async ({ page }) => {
		await openPage(page, "onetwo", "three");
		await selectText(page, [0, 3]);
		await page.keyboard.press("Enter");
		await page.keyboard.type("x");
		expect(await readShownTexts(page)).toEqual(["one", "xtwo", "three"]);
		await page.keyboard.press("Backspace");
		await page.keyboard.press("Backspace");
		expect(await readShownTexts(page)).toEqual(["onetwo", "three"]);
		await page.keyboard.press("End");
		await page.keyboard.press("Delete");
		await page.keyboard.press("Shift+Enter");
		await page.keyboard.type("y");
		expect(await readShownTexts(page)).toEqual(["onetwo\nythree"]);
		expect((await readCommittedTexts(page)).at(-1)).toEqual(["onetwo\nythree"]);
	});

	test("leaves the ends of the page alone", async ({ page }) => {
		await openPage(page, "one", "two");
		await page.keyboard.press("Backspace");
		await page.keyboard.press("Control+End");
		await page.keyboard.press("Delete");
		expect(await readCommittedTexts(page)).toEqual([]);
		await page.keyboard.type("x");
		expect(await readShownTexts(page)).toEqual(["one", "twox"]);
	});

	for (const { way, press, rest } of [
		{ way: "types over", press: "x", rest: "oxree" },
		{ way: "deletes", press: "Backspace", rest: "oree" },
		{ way: "cuts", press: "Control+x", rest: "oree" },
		{ way: "deletes forward", press: "Delete", rest: "oree" },
	]) {
		test(`${way} what is selected across paragraphs`, async ({ page }) => {
			await openPage(page, "one", { type: "futureChart" }, "two", "three", "z");
			await selectText(page, [0, 1], [3, 2]);
			await page.keyboard.press(press);
			expect(await readShownTexts(page)).toEqual([rest, "z"]);
			expect(await readCommittedTexts(page)).toEqual([[rest, "z"]]);
			await page.keyboard.type("!");
			expect((await readShownTexts(page))[0]).toBe(
				press === "x" ? "ox!ree" : "o!ree",
			);
			if (press === "Control+x") {
				const { commitInfos } = await readHarnessReports(page);
				expect(commitInfos[0]).toEqual({ undoStepKey: null });
				expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
					"ne\n\ntwo\n\nth",
				);
			}
		});
	}

	test("types over what is selected from code into text with a format", async ({
		page,
	}) => {
		await openPage(
			page,
			{ kind: "code", text: "one" },
			{ text: [{ text: "two", fontWeight: "bold" }] },
			"z",
		);
		await selectText(page, [0, 1], [1, 2]);
		await page.keyboard.type("xy");
		expect(await readCommittedTexts(page)).toEqual([
			["oxo", "z"],
			["oxyo", "z"],
		]);
	});

	test("empties the whole page and goes on writing", async ({ page }) => {
		await openPage(page, { kind: "heading1", text: "one" }, "two");
		await page.keyboard.press("Control+a");
		await page.keyboard.press("Backspace");
		await page.keyboard.type("new");
		const commits = (await readHarnessReports(page)).commits;
		expect(readPage(commits.at(-1)!)!.children).toEqual([
			{ id: expect.any(String), type: "paragraph", text: "new" },
		]);
	});

	for (const { what, blocks } of [
		{ what: "a heading", blocks: [{ kind: "heading1", text: "one" }] },
		{
			what: "a block it does not know and a quote",
			blocks: [{ type: "futureChart" }, { kind: "quote", text: "one" }],
		},
		{
			what: "code and a block it does not know",
			blocks: [{ kind: "code", text: "one" }, { type: "futureChart" }],
		},
	] as const) {
		for (const { way, write } of [
			{
				way: "a letter",
				write: (page: Page) => page.keyboard.press("x"),
			},
			{
				way: "text without a key",
				write: (page: Page) => page.keyboard.insertText("x"),
			},
			{
				way: "a word composed",
				write: async (page: Page) => {
					const ime = await ImeDriver.create(page);
					await ime.compose("n");
					await ime.confirm("x");
				},
			},
		]) {
			test(`leaves ${way} alone of the whole page, which was ${what}`, async ({
				page,
			}) => {
				await openPage(page, ...blocks);
				await page.keyboard.press("Control+a");
				await write(page);
				const { commits } = await readHarnessReports(page);
				expect(commits.map((file) => readPage(file)!.children)).toEqual([
					[
						{
							id: expect.not.stringMatching(/^p0$/),
							type: "paragraph",
							text: "x",
						},
					],
				]);
				await page.keyboard.type("y");
				expect(await readShownTexts(page)).toEqual(["xy"]);
			});
		}
	}

	test("puts text without a key in the place of what is selected across paragraphs", async ({
		page,
	}) => {
		await openPage(page, "one", { type: "futureChart" }, "two", "z");
		await selectText(page, [0, 1], [2, 2]);
		await page.keyboard.insertText("😀");
		expect(await readCommittedTexts(page)).toEqual([["o😀o", "z"]]);
		await page.keyboard.insertText("b");
		expect(await readShownTexts(page)).toEqual(["o😀bo", "z"]);
	});

	test("starts an empty page, whose first letter makes the first block", async ({
		page,
	}) => {
		await openPage(page);
		await page.keyboard.type("ab");
		expect(await readCommittedTexts(page)).toEqual([["a"], ["ab"]]);
		const [first, second] = (await readHarnessReports(page)).commits.map(
			(file) => readPage(file)!.children[0].id,
		);
		expect(first).toBe(second);
	});

	test("starts and leaves code", async ({ page }) => {
		await openPage(page, { kind: "code", text: "a" });
		await page.keyboard.press("End");
		await page.keyboard.press("Enter");
		await page.keyboard.type("b");
		await page.keyboard.press("Enter");
		await page.keyboard.press("Enter");
		await page.keyboard.type("c");
		expect(await readShownTexts(page)).toEqual(["a\nb", "c"]);

		await page.keyboard.press("ArrowUp");
		await page.keyboard.press("Control+Enter");
		await page.keyboard.type("d");
		expect(await readShownTexts(page)).toEqual(["a\nb", "d", "c"]);
	});

	test("puts the caret where the page is pressed, and at the nearest line beside it", async ({
		page,
	}) => {
		await openPage(page, "one", "two");
		const box = (await pageText(page).locator("> *").nth(1).boundingBox())!;
		await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2);
		await page.keyboard.type("x");
		// Left of the column, on the scroller itself.
		await page.mouse.click(box.x - 60, box.y + box.height / 2);
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("y");
		expect(await readShownTexts(page)).toEqual(["one", "ytwox"]);
	});

	test("selects from beside the text into it", async ({ page }) => {
		await openPage(page, "one", "two");
		const box = (await pageText(page).locator("> *").nth(0).boundingBox())!;
		await page.mouse.move(box.x - 60, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(box.x + 200, box.y + box.height / 2, { steps: 5 });
		await page.mouse.up();
		await page.keyboard.type("x");
		expect(await readShownTexts(page)).toEqual(["x", "two"]);
	});

	test("loses no letter to a host that hands every commit back", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([{ text: "<>" }, { text: "z" }]),
			isEchoing: true,
		});
		await selectText(page, [0, 1]);
		const text = Array.from({ length: 200 }, (_, i) =>
			String.fromCharCode(97 + (i % 26)),
		).join("");
		await page.keyboard.type(text);
		await expect.poll(() => readShownTexts(page)).toEqual([`<${text}>`, "z"]);
		expect(await readCommittedTexts(page)).toHaveLength(200);
		await page.keyboard.press("Control+z");
		expect(await readShownTexts(page)).toEqual(["<>", "z"]);
	});

	test("keeps the browser's own formats out", async ({ page }) => {
		await openPage(page, "one");
		await page.keyboard.press("Control+a");
		for (const key of ["Control+b", "Control+i", "Control+u", "Tab"]) {
			await page.keyboard.press(key);
		}
		await page.evaluate(() => document.execCommand("bold"));
		await expect(pageText(page)).toBeFocused();
		expect(await pageText(page).locator("b, strong, i, u, em").count()).toBe(0);
		expect(await readCommittedTexts(page)).toEqual([]);
	});
});
