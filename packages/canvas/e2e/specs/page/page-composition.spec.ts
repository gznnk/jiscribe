import type { Page } from "@playwright/test";

import { buildPageText } from "./buildPageText";
import {
	type HandleWindow,
	ImeDriver,
	pageText,
	readCommittedTexts,
	readShownTexts,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { flushFrames } from "../../support/cdpTouch";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { openHarness, readHarnessReports } from "../../support/openHarness";

/** Words composed by an input method, and what happens in the middle of one. */

const openPage = async (page: Page, ...texts: string[]): Promise<ImeDriver> => {
	await openHarness(page, {
		docText: buildPageText(texts.map((text) => ({ text }))),
	});
	await expect(pageText(page)).toBeFocused();
	return ImeDriver.create(page);
};

const setViewOnly = (page: Page, isViewOnly: boolean) =>
	page.evaluate((value) => {
		(
			window as unknown as {
				__setHarnessViewOnly: (isViewOnly: boolean) => void;
			}
		).__setHarnessViewOnly(value);
	}, isViewOnly);

const readHandle = (page: Page) =>
	page.evaluate(() => {
		const { history, interaction } = (window as unknown as HandleWindow)
			.__canvasHandle;
		return {
			canUndo: history.canUndo(),
			isUndone: history.undo(),
			editingTextId: interaction.getStatus().editingTextId,
		};
	});

test.describe("page: composing a word", () => {
	test("hands it over once, when it is confirmed as shown or as another", async ({
		page,
	}) => {
		const ime = await openPage(page, "");
		await ime.compose("n");
		await ime.compose("に");
		expect(await readCommittedTexts(page)).toEqual([]);
		await ime.confirm("に");
		expect(await readCommittedTexts(page)).toEqual([["に"]]);
		await ime.compose("ほん");
		await ime.confirm("本");
		expect(await readCommittedTexts(page)).toEqual([["に"], ["に本"]]);
		await page.keyboard.type("x");
		expect(await readShownTexts(page)).toEqual(["に本x"]);
	});

	test("hands nothing over when it is cancelled", async ({ page }) => {
		const ime = await openPage(page, "a");
		await ime.compose("に");
		await ime.cancel();
		expect(await readShownTexts(page)).toEqual(["a"]);
		expect(await readCommittedTexts(page)).toEqual([]);
		await page.keyboard.type("x");
		expect(await readCommittedTexts(page)).toEqual([["xa"]]);
	});

	test("hands over each of five in a row without a pause", async ({ page }) => {
		await openPage(page, "");
		const client = await page.context().newCDPSession(page);
		const words = ["一", "二", "三", "四", "五"];
		// Not awaited one by one: the next is under way when the one before is handed over.
		await Promise.all(
			words.flatMap((text) => [
				client.send("Input.imeSetComposition", {
					text,
					selectionStart: 1,
					selectionEnd: 1,
				}),
				client.send("Input.insertText", { text }),
			]),
		);
		await flushFrames(page);
		expect(await readCommittedTexts(page)).toEqual(
			words.map((_word, i) => [words.slice(0, i + 1).join("")]),
		);
	});

	test("puts it in the place of what is selected across paragraphs", async ({
		page,
	}) => {
		const ime = await openPage(page, "one", "two", "three");
		await selectText(page, [0, 1], [2, 2]);
		await ime.compose("に");
		await ime.compose("日");
		await ime.confirm("日");
		expect(await readShownTexts(page)).toEqual(["o日ree"]);
		expect((await readCommittedTexts(page)).at(-1)).toEqual(["o日ree"]);
	});

	test("puts it in the place of what is selected from code into text with a format", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([
				{ kind: "code", text: "one" },
				{ type: "futureChart" },
				{ text: [{ text: "two", fontWeight: "bold" }] },
				{ text: "z" },
			]),
		});
		await selectText(page, [0, 1], [2, 2]);
		const ime = await ImeDriver.create(page);
		await ime.compose("に");
		await ime.compose("日");
		await ime.confirm("日");
		expect(await readCommittedTexts(page)).toEqual([["o日o", "z"]]);
	});

	test("starts an empty page with one", async ({ page }) => {
		const ime = await openPage(page);
		await ime.compose("に");
		await ime.compose("日本");
		await ime.confirm("日本");
		expect(await readCommittedTexts(page)).toEqual([["日本"]]);
	});

	test("changes nothing of a selected block it does not know", async ({
		page,
	}) => {
		await openHarness(page, {
			docText: buildPageText([{ text: "a" }, { type: "futureChart" }]),
		});
		await page.locator("[data-unknown-type]").click();
		const ime = await ImeDriver.create(page);
		await ime.compose("に");
		await ime.compose("にほ");
		await ime.cancel();
		expect(await readShownTexts(page)).toEqual(["a", "futureChart"]);
		expect(await readCommittedTexts(page)).toEqual([]);
		// Still selected, and deleted by the next press.
		await page.keyboard.press("Backspace");
		expect(await readCommittedTexts(page)).toEqual([["a"]]);
	});
});

test.describe("page: in the middle of a word", () => {
	test("made to be only read, hands the word over and stops", async ({
		page,
	}) => {
		const ime = await openPage(page, "a");
		await ime.compose("日本");
		await setViewOnly(page, true);
		await expect(page.getByRole("textbox")).toHaveCount(0);
		expect(await readCommittedTexts(page)).toEqual([["日本a"]]);
		await setViewOnly(page, false);
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("x");
		expect((await readCommittedTexts(page)).at(-1)).toEqual(["日本xa"]);
	});

	test("without the focus, hands it over and goes on once it is back", async ({
		page,
	}) => {
		const ime = await openPage(page, "a");
		await ime.compose("日本");
		await page.evaluate(() => {
			const surface = document.activeElement as HTMLElement;
			surface.blur();
			surface.focus();
		});
		await flushFrames(page);
		expect(await readCommittedTexts(page)).toEqual([["日本a"]]);
		await page.keyboard.type("x");
		expect((await readCommittedTexts(page)).at(-1)).toEqual(["日本xa"]);
	});

	test("another file takes nothing of it, and is written in at once", async ({
		page,
	}) => {
		const ime = await openPage(page, "a");
		await ime.compose("日本");
		await loadHarnessDoc(page, buildPageText([{ text: "other" }]), "other");
		await expect.poll(() => readShownTexts(page)).toEqual(["other"]);
		await expect(pageText(page)).toBeFocused();
		await flushFrames(page);
		expect(await readCommittedTexts(page)).toEqual([]);
		await ime.compose("に");
		await ime.confirm("に");
		await page.keyboard.type("x");
		expect((await readCommittedTexts(page)).at(-1)).toEqual(["にxother"]);
	});

	test("undoes nothing for the host, and tells it which paragraph is written", async ({
		page,
	}) => {
		const ime = await openPage(page, "a");
		await page.keyboard.type("x");
		expect(await readHandle(page)).toMatchObject({ canUndo: true });
		await page.keyboard.type("y");
		await ime.compose("日本");
		expect(await readHandle(page)).toEqual({
			canUndo: false,
			isUndone: false,
			editingTextId: "p0",
		});
		await ime.confirm("日本");
		expect(await readShownTexts(page)).toEqual(["y日本a"]);
		expect(await readHandle(page)).toMatchObject({ editingTextId: null });
		expect((await readHarnessReports(page)).commitInfos).toHaveLength(5);
	});
});
