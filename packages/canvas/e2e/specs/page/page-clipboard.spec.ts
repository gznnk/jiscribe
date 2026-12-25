import type { Page } from "@playwright/test";

import { buildPageText, type PageParagraph } from "./buildPageText";
import {
	ImeDriver,
	pageText,
	pageTextMenu,
	readCommittedTexts,
	readShownTexts,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { flushFrames } from "../../support/cdpTouch";
import { loadHarnessDoc } from "../../support/loadHarnessDoc";
import { openHarness } from "../../support/openHarness";

/** What is brought into a page from elsewhere, and what is moved about on it. */

type Block = PageParagraph | { type: string };

const openPage = async (page: Page, ...blocks: Block[]): Promise<void> => {
	await openHarness(page, { docText: buildPageText(blocks) });
	await expect(pageText(page)).toBeFocused();
};

const paste = async (page: Page, text: string): Promise<void> => {
	await page.evaluate((value) => navigator.clipboard.writeText(value), text);
	await page.keyboard.press("Control+v");
	await flushFrames(page);
};

/** Puts a picture alone on the clipboard, as a copied screenshot is. */
const copyPicture = (page: Page) =>
	page.evaluate(async () => {
		const canvas = document.createElement("canvas");
		const blob = await new Promise<Blob>((resolve) => {
			canvas.toBlob((picture) => resolve(picture!));
		});
		await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
	});

test.describe("page: pasting", () => {
	test("puts in a paragraph a line, over what is selected, as one step", async ({
		page,
	}) => {
		await openPage(page, { text: "one" }, { text: "two" });
		await selectText(page, [0, 1], [1, 2]);
		await paste(page, "x\n\ny");
		await page.keyboard.type("!");
		expect(await readShownTexts(page)).toEqual(["ox", "y!o"]);
		await page.keyboard.press("Control+z");
		await page.keyboard.press("Control+z");
		expect(await readShownTexts(page)).toEqual(["one", "two"]);
	});

	test("changes nothing by a picture alone", async ({ page }) => {
		await openPage(page, { text: "one" });
		await copyPicture(page);
		await page.keyboard.press("Control+a");
		await page.keyboard.press("Control+v");
		await flushFrames(page);
		await expect(pageText(page)).toBeFocused();
		expect(await readCommittedTexts(page)).toEqual([]);
		await page.keyboard.type("x");
		expect(await readCommittedTexts(page)).toEqual([["x"]]);
	});

	test("keeps lines together in code, and leaves a selected block above", async ({
		page,
	}) => {
		await openPage(page, { kind: "code", text: "ab" }, { type: "futureChart" });
		await selectText(page, [0, 1]);
		await paste(page, "1\n\n2");
		await page.locator("[data-unknown-type]").click();
		await paste(page, "x");
		expect(await readShownTexts(page)).toEqual([
			"a1\n\n2b",
			"futureChart",
			"x",
		]);
	});

	for (const { end, finish, word } of [
		{
			end: "confirmed",
			finish: (ime: ImeDriver) => ime.confirm("日"),
			word: "日",
		},
		{ end: "cancelled", finish: (ime: ImeDriver) => ime.cancel(), word: "" },
	]) {
		test(`twice while a word is composed, waits until it is ${end}`, async ({
			page,
		}) => {
			await openPage(page, { text: "a" });
			const ime = await ImeDriver.create(page);
			await ime.compose("に");
			// By the event: pressed, the key would end the composition first.
			await pageText(page).evaluate((surface) => {
				for (const text of ["one ", "two"]) {
					const clipboardData = new DataTransfer();
					clipboardData.setData("text/plain", text);
					surface.dispatchEvent(
						new ClipboardEvent("paste", {
							clipboardData,
							bubbles: true,
							cancelable: true,
						}),
					);
				}
			});
			expect(await readShownTexts(page)).toEqual(["にa"]);
			await finish(ime);
			expect(await readShownTexts(page)).toEqual([`${word}one twoa`]);
			await page.keyboard.type("x");
			expect(await readShownTexts(page)).toEqual([`${word}one twoxa`]);
		});
	}
});

/** A point on screen in the text of a block, `offset` characters from its start. */
const pointInText = (page: Page, block: number, offset: number) =>
	pageText(page).evaluate(
		(surface, [index, characters]) => {
			const range = document.createRange();
			range.setStart(surface.children[index].firstChild!, characters);
			const { x, y, height } = range.getBoundingClientRect();
			return { x, y: y + height / 2 };
		},
		[block, offset],
	);

/** Drags what is selected from a point in it to another, with something done on the way. */
const dragText = async (
	page: Page,
	from: [block: number, offset: number],
	to: [block: number, offset: number],
	onWay: () => Promise<void> = async () => {},
): Promise<void> => {
	const start = await pointInText(page, ...from);
	const target = await pointInText(page, ...to);
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	await page.mouse.move(start.x + 10, start.y + 4, { steps: 3 });
	await onWay();
	await page.mouse.move(target.x, target.y, { steps: 5 });
	await page.mouse.up();
	await flushFrames(page);
};

test.describe("page: moving text by dragging it", () => {
	test("leaves a word standing in one place, still selected", async ({
		page,
	}) => {
		await openPage(page, { text: "one two" }, { text: "three" });
		await selectText(page, [0, 0], [0, 4]);
		await expect(pageTextMenu(page)).toBeVisible();
		// The menu would be in the way.
		await dragText(page, [0, 2], [1, 2], () =>
			expect(pageTextMenu(page)).toHaveCount(0),
		);
		await expect(pageTextMenu(page)).toBeVisible();
		expect(await readShownTexts(page)).toEqual(["two", "thone ree"]);
		expect(await readCommittedTexts(page)).toHaveLength(1);
		await page.keyboard.type("x");
		expect(await readShownTexts(page)).toEqual(["two", "thxree"]);
		await page.keyboard.press("Control+z");
		await page.keyboard.press("Control+z");
		expect(await readShownTexts(page)).toEqual(["one two", "three"]);
	});

	test("takes a block it does not know along, but not into code", async ({
		page,
	}) => {
		await openPage(
			page,
			{ text: "ab" },
			{ type: "futureChart" },
			{ text: "cd" },
			{ text: "ef" },
			{ kind: "code", text: "gh" },
		);
		await selectText(page, [0, 1], [2, 1]);
		await dragText(page, [2, 0], [4, 1]);
		expect(await readCommittedTexts(page)).toEqual([]);
		await selectText(page, [0, 1], [2, 1]);
		await dragText(page, [2, 0], [3, 2]);
		expect(await readShownTexts(page)).toEqual([
			"ad",
			"efb",
			"futureChart",
			"c",
			"gh",
		]);
	});

	test("moves the words as they are when they are let go", async ({ page }) => {
		const rest = [{ text: "z" }];
		await openPage(page, { text: "one two" }, ...rest);
		await selectText(page, [0, 0], [0, 3]);
		await dragText(page, [0, 1], [1, 0], async () => {
			await loadHarnessDoc(
				page,
				buildPageText([{ text: "onne two" }, ...rest]),
			);
			await expect.poll(() => readShownTexts(page)).toEqual(["onne two", "z"]);
		});
		expect(await readShownTexts(page)).toEqual([" two", "onnez"]);
	});

	test("moves nothing when their paragraph is gone by then", async ({
		page,
	}) => {
		await openPage(page, { text: "a" }, { text: "z" }, { text: "one two" });
		await selectText(page, [2, 0], [2, 3]);
		const after = ["a", "z"];
		await dragText(page, [2, 1], [0, 0], async () => {
			await loadHarnessDoc(
				page,
				buildPageText(after.map((text) => ({ text }))),
			);
			await expect.poll(() => readShownTexts(page)).toEqual(after);
		});
		expect(await readShownTexts(page)).toEqual(after);
		expect(await readCommittedTexts(page)).toEqual([]);
	});

	test("takes no file", async ({ page }) => {
		await openPage(page, { text: "a" });
		const isRefused = await pageText(page).evaluate((surface) => {
			const dataTransfer = new DataTransfer();
			dataTransfer.items.add(new File(["x"], "x.txt", { type: "text/plain" }));
			const drop = new DragEvent("drop", {
				dataTransfer,
				bubbles: true,
				cancelable: true,
				clientX: 100,
				clientY: 100,
			});
			surface.dispatchEvent(drop);
			return drop.defaultPrevented;
		});
		expect(isRefused).toBe(true);
		expect(await readCommittedTexts(page)).toEqual([]);
	});
});
