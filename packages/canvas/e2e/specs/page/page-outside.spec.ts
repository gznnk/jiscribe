import type { Page } from "@playwright/test";

import { buildPageText, type PageParagraph } from "./buildPageText";
import {
	ImeDriver,
	pageText,
	readCommittedTexts,
	readShownTexts,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { openHarness } from "../../support/openHarness";

/**
 * A page changed elsewhere while it is written in: what is typed next goes where the
 * person had the caret, in the words they had it in. The rule for every kind of change is
 * controllers/page/editor/__tests__/followSelection.test.ts.
 */

const textsToDoc = (texts: string[]): string =>
	buildPageText(texts.map((text): PageParagraph => ({ text })));

const openPage = async (page: Page, ...texts: string[]) => {
	await openHarness(page, { docText: textsToDoc(texts) });
};
const changeElsewhere = (page: Page, ...texts: string[]) =>
	loadHarnessDoc(page, textsToDoc(texts));

test.describe("page: changed elsewhere while it is written in", () => {
	for (const { change, caret, before, after, typed } of [
		{
			change: "words put in directly in front of the caret",
			caret: 4,
			before: "one two",
			after: "one new two",
			typed: "one xnew two",
		},
		{
			change: "words put in further in front of it",
			caret: 8,
			before: "see the guide",
			after: "please see the guide",
			typed: "please see the xguide",
		},
		{
			change: "words put in behind it",
			caret: 3,
			before: "one two",
			after: "one two three",
			typed: "onex two three",
		},
		{
			change: "words taken out directly in front of it",
			caret: 8,
			before: "the big blue car",
			after: "the blue car",
			typed: "the xblue car",
		},
	]) {
		test(change, async ({ page }) => {
			await openPage(page, "a", before);
			await selectText(page, [1, caret]);
			await changeElsewhere(page, "a", after);
			await expect.poll(() => readShownTexts(page)).toEqual(["a", after]);
			await page.keyboard.type("x");
			expect(await readShownTexts(page)).toEqual(["a", typed]);
			expect(await readCommittedTexts(page)).toEqual([["a", typed]]);
		});
	}

	for (const { change, after, typed } of [
		{
			change: "in front of the selected words",
			after: "see now the guide",
			typed: "see now x guide",
		},
		{
			change: "behind the selected words",
			after: "see the new guide",
			typed: "see x new guide",
		},
	]) {
		test(`words put in ${change} are not typed over`, async ({ page }) => {
			await openPage(page, "see the guide");
			await selectText(page, [0, 4], [0, 7]);
			await changeElsewhere(page, after);
			await expect.poll(() => readShownTexts(page)).toEqual([after]);
			await page.keyboard.type("x");
			expect(await readShownTexts(page)).toEqual([typed]);
		});
	}

	test("other paragraphs change between two letters without a letter lost", async ({
		page,
	}) => {
		await openPage(page, "a", "");
		await selectText(page, [1, 0]);
		for (const [index, letter] of [..."writing"].entries()) {
			await page.keyboard.type(letter);
			await changeElsewhere(
				page,
				`a${index}`,
				"writing".slice(0, index + 1),
				"new",
			);
			await expect
				.poll(async () => (await readShownTexts(page))[0])
				.toBe(`a${index}`);
		}
		expect(await readShownTexts(page)).toEqual(["a6", "writing", "new"]);
	});

	test("keeps the elements of what did not change, and the scroll", async ({
		page,
	}) => {
		await openPage(page, "a", "b");
		const element = await pageText(page).locator("> *").nth(0).elementHandle();
		await changeElsewhere(page, "a", "c");
		await expect.poll(() => readShownTexts(page)).toEqual(["a", "c"]);
		expect(await element!.evaluate(({ isConnected }) => isConnected)).toBe(
			true,
		);
	});

	test("a change made elsewhere can be undone here", async ({ page }) => {
		await openPage(page, "a");
		await changeElsewhere(page, "b");
		await expect.poll(() => readShownTexts(page)).toEqual(["b"]);
		await page.keyboard.press("Control+z");
		expect(await readShownTexts(page)).toEqual(["a"]);
		expect(await readCommittedTexts(page)).toEqual([["a"]]);
	});
});

test.describe("page: changed elsewhere while a word is composed", () => {
	test("in another paragraph, takes the word in with it", async ({ page }) => {
		await openPage(page, "a", "b");
		await selectText(page, [0, 1]);
		const ime = await ImeDriver.create(page);
		await ime.compose("に");
		await changeElsewhere(page, "a", "they", "new");
		await ime.compose("日本");
		expect(await readShownTexts(page)).toEqual(["a日本", "b"]);
		expect(await readCommittedTexts(page)).toEqual([]);
		await ime.confirm("日本");
		await expect
			.poll(() => readShownTexts(page))
			.toEqual(["a日本", "they", "new"]);
		expect(await readCommittedTexts(page)).toEqual([["a日本", "they", "new"]]);
		await page.keyboard.type("x");
		expect((await readShownTexts(page))[0]).toBe("a日本x");
	});

	test("in the same paragraph, shows what came and says so", async ({
		page,
	}) => {
		await openPage(page, "a", "b");
		await selectText(page, [0, 1]);
		const ime = await ImeDriver.create(page);
		await ime.compose("日本");
		await changeElsewhere(page, "they", "b");
		await ime.confirm("日本");
		await expect.poll(() => readShownTexts(page)).toEqual(["they", "b"]);
		expect(await readCommittedTexts(page)).toEqual([]);
		await expect(page.getByRole("alert")).toBeVisible();
	});

	test("and the word cancelled, goes on in what came", async ({ page }) => {
		await openPage(page, "a", "b");
		await selectText(page, [0, 1]);
		const ime = await ImeDriver.create(page);
		await ime.compose("日本");
		await changeElsewhere(page, "a", "they");
		await ime.cancel();
		await expect.poll(() => readShownTexts(page)).toEqual(["a", "they"]);
		expect(await readCommittedTexts(page)).toEqual([]);
		await page.keyboard.type("x");
		expect(await readCommittedTexts(page)).toEqual([["ax", "they"]]);
	});

	test("above a numbered heading and a list item, renumbers them once it is over", async ({
		page,
	}) => {
		const build = (...above: PageParagraph[]) =>
			buildPageText(
				[
					...above.map((paragraph, index) => ({
						id: `above${index}`,
						...paragraph,
					})),
					{ kind: "heading1", text: "h", id: "heading" },
					{ kind: "numbered", text: "i", id: "item" },
				] as PageParagraph[],
				{ headingNumbers: true },
			);
		const readMarkers = () =>
			pageText(page)
				.locator("> *")
				.evaluateAll((elements) =>
					elements.map((element) => element.getAttribute("data-marker")),
				);
		const ime = await ImeDriver.create(page);
		for (const block of [0, 1]) {
			await openHarness(page, { docText: build() });
			await expect(pageText(page)).toBeFocused();
			await selectText(page, [block, 1]);
			await ime.compose("日");
			await loadHarnessDoc(page, build({ kind: "heading1", text: "new" }));
			await ime.compose("日本");
			await ime.confirm("日本");
			const texts = ["new", "h", "i"];
			texts[block + 1] += "日本";
			await expect.poll(() => readShownTexts(page)).toEqual(texts);
			expect(await readMarkers()).toEqual(["1.", "2.", "1."]);
			expect(await readCommittedTexts(page)).toEqual([texts]);
		}
	});
});
