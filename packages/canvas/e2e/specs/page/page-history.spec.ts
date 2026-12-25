import type { Page } from "@playwright/test";

import { buildPageText } from "./buildPageText";
import {
	type HandleWindow,
	pageText,
	readCommittedTexts,
	readShownTexts,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { openHarness, readHarnessReports } from "../../support/openHarness";

/** Undoing on a page, by every way there is to ask for it. */

const openPage = async (page: Page, hasOwnHistory = false): Promise<void> => {
	await openHarness(page, {
		docText: buildPageText([{ text: "" }]),
		hasOwnHistory,
	});
	await expect(pageText(page)).toBeFocused();
};

const undoByMenu = (page: Page) =>
	page.evaluate(() => {
		document.activeElement!.dispatchEvent(
			new InputEvent("beforeinput", {
				inputType: "historyUndo",
				bubbles: true,
				cancelable: true,
			}),
		);
	});

const callHistory = (page: Page, method: "undo" | "redo" | "canUndo") =>
	page.evaluate(
		(name) =>
			(window as unknown as HandleWindow).__canvasHandle.history[name](),
		method,
	);

test.describe("page: undo and redo", () => {
	test("go back a stretch of typing at a time, by the keys, the browser's menu and the handle", async ({
		page,
	}) => {
		await openPage(page);
		await page.keyboard.type("one");
		await page.keyboard.press("Enter");
		await page.keyboard.type("two");
		const steps: [() => Promise<unknown>, string[]][] = [
			[() => page.keyboard.press("Control+z"), [""]],
			[() => page.keyboard.press("Control+y"), ["one", "two"]],
			[() => undoByMenu(page), [""]],
			[() => page.keyboard.press("Control+Shift+z"), ["one", "two"]],
			[() => callHistory(page, "undo"), [""]],
			[() => callHistory(page, "redo"), ["one", "two"]],
		];
		for (const [step, expected] of steps) {
			await step();
			expect(await readShownTexts(page)).toEqual(expected);
			expect((await readCommittedTexts(page)).at(-1)).toEqual(expected);
		}
		const { commits, commitInfos } = await readHarnessReports(page);
		expect(commits).toHaveLength(7 + steps.length);
		expect(commitInfos.slice(7).map(({ undoStepKey }) => undoStepKey)).toEqual(
			steps.map(() => null),
		);
	});

	test("ask a host with a history of its own, whose handle still moves the page's", async ({
		page,
	}) => {
		await openPage(page, true);
		await page.keyboard.type("one");
		await page.keyboard.press("Control+z");
		await undoByMenu(page);
		await page.keyboard.press("Control+y");
		expect((await readHarnessReports(page)).historyRequests).toEqual([
			"undo",
			"undo",
			"redo",
		]);
		expect(await readShownTexts(page)).toEqual(["one"]);
		expect(await callHistory(page, "undo")).toBe(true);
		expect(await readShownTexts(page)).toEqual([""]);
	});

	test("bring nothing of the file before into another", async ({ page }) => {
		await openPage(page);
		await page.keyboard.type("one");
		await loadHarnessDoc(page, buildPageText([{ text: "other" }]), "other");
		await expect.poll(() => readShownTexts(page)).toEqual(["other"]);
		expect(await callHistory(page, "canUndo")).toBe(false);
		await page.keyboard.press("Control+z");
		expect(await readShownTexts(page)).toEqual(["other"]);
	});
});
