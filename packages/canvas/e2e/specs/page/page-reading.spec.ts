import type { Page } from "@playwright/test";

import { buildPageText } from "./buildPageText";
import { expect, test } from "../../fixtures";
import { flushFrames } from "../../support/cdpTouch";
import { openHarness } from "../../support/openHarness";

/**
 * What a reader does with the text of a page: selects it, copies it and follows its
 * links.
 */

const LINK = "https://example.com/docs";

/** How long a second tab is given to turn up where one alone may. */
const NO_TAB_WAIT_MS = 400;

const DOC_TEXT = buildPageText(
	[
		{ kind: "heading1", text: "Scope" },
		{ kind: "bullet", text: "first" },
		{ kind: "bullet", listLevel: 1, text: "second" },
		{ text: [{ text: "See " }, { text: "the docs", link: LINK }] },
	],
	{ headingNumbers: true },
);

/** The point just inside the left or right end of the text of the block called `text`. */
const endOfText = async (page: Page, text: string, end: "left" | "right") => {
	const { x, y, width, height } = await page
		.getByText(text, { exact: true })
		.evaluate((element) => {
			const range = document.createRange();
			range.selectNodeContents(element);
			return range.getBoundingClientRect().toJSON() as DOMRect;
		});
	return { x: end === "left" ? x + 1 : x + width - 1, y: y + height / 2 };
};

const copySelection = async (page: Page): Promise<string> => {
	// The page takes a selection in on `selectionchange`, which comes after the input.
	await flushFrames(page);
	await page.keyboard.press("Control+c");
	return await page.evaluate(() => navigator.clipboard.readText());
};

test.describe("page: selecting and copying", () => {
	test("copies the text dragged over, across paragraphs and without the marks before them", async ({
		page,
	}) => {
		await openHarness(page, { docText: DOC_TEXT });
		const from = await endOfText(page, "Scope", "left");
		const to = await endOfText(page, "second", "right");
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(to.x, to.y, { steps: 6 });
		await page.mouse.up();

		expect(await copySelection(page)).toBe("Scope\n\nfirst\n\nsecond");
	});

	test("copies a selection that reaches into the text of the host", async ({
		page,
	}) => {
		// A browser lets no selection out of a text being edited.
		await openHarness(page, { docText: DOC_TEXT }, "?viewOnly");
		// One inside the page first, which must not be what is copied.
		const word = await endOfText(page, "Scope", "left");
		await page.mouse.dblclick(word.x, word.y);
		expect(await copySelection(page)).toBe("Scope");
		await page.evaluate(() => {
			const hostText = document.createElement("p");
			hostText.textContent = "of the host";
			document.body.append(hostText);
			const last = [...document.querySelectorAll("[data-paragraph-kind]")].at(
				-1,
			)!;
			getSelection()!.setBaseAndExtent(last.firstChild!, 0, hostText, 1);
		});

		const copied = await copySelection(page);
		expect(copied).toContain("See the docs");
		expect(copied).toContain("of the host");
	});
});

test.describe("page: links", () => {
	/** Opens the page and gives the presses on its link, and the tabs they have opened. */
	const openLinks = async (page: Page, search: string) => {
		// Answered from here, so no test reaches the network.
		await page
			.context()
			.route("https://example.com/**", (route) =>
				route.fulfill({ contentType: "text/html", body: "opened" }),
			);
		await openHarness(page, { docText: DOC_TEXT }, search);
		const openedPages: Page[] = [];
		page.context().on("page", (openedPage) => openedPages.push(openedPage));
		return async (modifiers: "Control"[] = []): Promise<string[]> => {
			await page.getByRole("link").click({ modifiers });
			await page.waitForTimeout(NO_TAB_WAIT_MS);
			return openedPages.splice(0).map((openedPage) => openedPage.url());
		};
	};

	test("open once, in a tab of their own, on a plain click while the page is only read", async ({
		page,
	}) => {
		const pressLink = await openLinks(page, "?viewOnly");
		const pageUrl = page.url();
		expect(await pressLink()).toEqual([LINK]);
		expect(page.url()).toBe(pageUrl);
	});

	test("open once on a click with Ctrl while the page is written, and take the caret on a plain one", async ({
		page,
	}) => {
		const pressLink = await openLinks(page, "");
		const pageUrl = page.url();
		expect(await pressLink()).toEqual([]);
		await page.keyboard.type("x");
		expect(await page.getByRole("link").innerText()).toMatch(/.+x.+/);
		expect(await pressLink(["Control"])).toEqual([LINK]);
		expect(page.url()).toBe(pageUrl);
	});
});
