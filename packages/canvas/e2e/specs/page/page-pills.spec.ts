import type { Page } from "@playwright/test";

import { buildPageText } from "./buildPageText";
import {
	pageFrame,
	pageKindPicker,
	pageText,
	pageTextMenu,
	readCommittedTexts,
	readSelectedText,
	readShownTexts,
	selectText,
} from "./pageDriver";
import { expect, test } from "../../fixtures";
import { flushFrames } from "../../support/cdpTouch";
import { openHarness } from "../../support/openHarness";

/** The two pills over a page, with the mouse and with the keyboard alone, and the shortcut help. */

const openPage = async (
	page: Page,
	blocks: Parameters<typeof buildPageText>[0],
	search = "",
) => {
	await openHarness(
		page,
		{ docText: buildPageText(blocks), hasToolbarSlot: true },
		search,
	);
	await expect(pageText(page)).toBeFocused();
};

const hostButton = (page: Page) => page.getByRole("button", { name: /^Host/ });
const undoButton = (page: Page) => page.locator('[data-action="command:undo"]');
const helpButton = (page: Page) =>
	page.locator('[data-action="command:shortcutHelp"]');
const help = (page: Page) => page.getByText("Typed at the start of a line");

test.describe("page: the pills", () => {
	test("hold what the host puts there, which keeps its own presses and keys", async ({
		page,
	}) => {
		await openPage(page, [{ text: "one" }]);
		await hostButton(page).click();
		await expect(hostButton(page)).toHaveText("Host 1");
		await page.getByLabel("Host input").click();
		await expect(page.getByLabel("Host input")).toBeFocused();
		await page.keyboard.type("a b");
		await page.keyboard.press("Backspace");
		await expect(page.getByLabel("Host input")).toHaveValue("a ");
		expect(await readCommittedTexts(page)).toEqual([]);
	});

	test("undo and redo, with the selection left in the text", async ({
		page,
	}) => {
		await openPage(page, [{ text: "one" }]);
		await expect(undoButton(page)).toBeDisabled();
		await page.keyboard.type("x");
		await undoButton(page).click();
		expect(await readShownTexts(page)).toEqual(["one"]);
		await expect(undoButton(page)).toBeDisabled();
		await page.locator('[data-action="command:redo"]').click();
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("y");
		expect(await readShownTexts(page)).toEqual(["xyone"]);
	});

	test("leave the focus in the text when their last step is taken by the keyboard", async ({
		page,
	}) => {
		await openPage(page, [{ text: "one" }]);
		await page.keyboard.type("x");
		await undoButton(page).focus();
		await page.keyboard.press("Enter");
		await expect(undoButton(page)).toBeDisabled();
		await flushFrames(page);
		await expect(pageText(page)).toBeFocused();
		expect(await readShownTexts(page)).toEqual(["one"]);
		const redoButton = page.locator('[data-action="command:redo"]');
		await redoButton.focus();
		await page.keyboard.press("Space");
		await expect(redoButton).toBeDisabled();
		await flushFrames(page);
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("y");
		expect(await readShownTexts(page)).toEqual(["xyone"]);
	});

	test("write nothing in the text by a key still held after the last step", async ({
		page,
	}) => {
		await openPage(page, [{ text: "one" }]);
		await page.keyboard.type("x");
		await undoButton(page).focus();
		await page.keyboard.down("Enter");
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.down("Enter");
		await page.keyboard.up("Enter");
		await flushFrames(page);
		expect(await readShownTexts(page)).toEqual(["one"]);
		await page.keyboard.press("Enter");
		expect(await readShownTexts(page)).toEqual(["", "one"]);
	});

	test("show every kind in a low frame, the list scrolled", async ({
		page,
	}) => {
		await openPage(page, [{ text: "one" }]);
		await page.addStyleTag({ content: ".app { height: 260px !important; }" });
		await pageKindPicker(page).click();
		const panel = (await page.locator('[data-action="panel"]').boundingBox())!;
		const frame = (await pageFrame(page).boundingBox())!;
		expect(panel.y + panel.height).toBeLessThanOrEqual(
			frame.y + frame.height - 8,
		);
		const code = page.getByRole("button", { name: "Code" });
		await expect(code).not.toBeInViewport();
		await page.mouse.move(panel.x + 20, panel.y + 60);
		await page.mouse.wheel(0, 1000);
		await expect(code).toBeInViewport({ ratio: 1 });
		await code.click();
		await expect(pageKindPicker(page)).toHaveText("Code");
	});

	test("say the kinds of what is selected, and mark the current one in the list", async ({
		page,
	}) => {
		await openPage(page, [
			{ kind: "quote", text: "one" },
			{ text: "two" },
			{ type: "futureChart" },
		]);
		const picker = pageKindPicker(page);
		await expect(picker).toHaveText("Quote");
		await picker.click();
		await expect(page.locator('[data-action^="set:paragraphKind"]')).toHaveText(
			[
				"Title",
				"Heading 1",
				"Heading 2",
				"Heading 3",
				"Body",
				"Bulleted list",
				"Numbered list",
				"Quote",
				"Code",
			],
		);
		await expect(page.locator('[aria-current="true"]')).toHaveText("Quote");
		await picker.click();
		await expect(page.locator("[aria-current]")).toHaveCount(0);
		await picker.click();
		await expect(page.locator("[aria-current]")).not.toHaveCount(0);
		await pageText(page).locator("> *").nth(1).click();
		await expect(page.locator("[aria-current]")).toHaveCount(0);
		await selectText(page, [0, 0], [1, 1]);
		await expect(picker).toHaveText("Mixed");
		await page.locator("[data-unknown-type]").click();
		await expect(picker).toBeDisabled();
	});

	test("are reached by the keyboard alone, into the list of kinds and back", async ({
		page,
	}) => {
		await openPage(page, [{ text: "one" }]);
		await page.keyboard.press("Escape");
		await expect(pageFrame(page)).toBeFocused();
		await page.keyboard.press("Tab");
		await expect(hostButton(page)).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(hostButton(page)).toHaveText("Host 1");
		const picker = pageKindPicker(page);
		for (let presses = 0; presses < 5; presses++) {
			if (await picker.evaluate((el) => el === document.activeElement)) {
				break;
			}
			await page.keyboard.press("Tab");
		}
		await expect(picker).toBeFocused();
		await page.keyboard.press("Space");
		await page.keyboard.press("Tab");
		await expect(page.getByRole("button", { name: "Title" })).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(page.getByRole("button", { name: "Title" })).toHaveCount(0);
		await expect(pageText(page)).toBeFocused();

		await picker.focus();
		await page.keyboard.press("Enter");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Tab");
		await page.keyboard.press("Enter");
		await expect(picker).toHaveText("Heading 1");
		await expect(pageText(page)).toBeFocused();
		await page.keyboard.type("x");
		expect(await readShownTexts(page)).toEqual(["xone"]);

		await picker.focus();
		await page.keyboard.press("Escape");
		await expect(pageFrame(page)).toBeFocused();
	});

	test("are drawn on the dark page and on the light one in its own colors", async ({
		page,
	}) => {
		const readColors = () =>
			pageKindPicker(page).evaluate((element) => {
				const { color } = getComputedStyle(element);
				const { backgroundColor } = getComputedStyle(
					element.closest('[data-testid="toolbar-pill:start"]')!,
				);
				const readLightness = (css: string) =>
					css
						.match(/[\d.]+/g)!
						.slice(0, 3)
						.map(Number)
						.reduce((a, b) => a + b);
				return readLightness(color) > readLightness(backgroundColor);
			});
		await openPage(page, [{ text: "one" }]);
		expect(await readColors()).toBe(true);
		await openPage(page, [{ text: "one" }], "?lightTheme");
		expect(await readColors()).toBe(false);
	});
});

test.describe("page: the shortcut help", () => {
	const closings: [string, (page: Page) => Promise<void>][] = [
		["Escape", (page) => page.keyboard.press("Escape")],
		[
			"its button",
			(page) => page.getByRole("button", { name: /close/i }).click(),
		],
		["a press beside it", (page) => page.mouse.click(20, 500)],
	];
	for (const [way, close] of closings) {
		test(`leaves the text behind it alone, closed by ${way}`, async ({
			page,
		}) => {
			await openPage(page, [{ text: "one" }, { text: "two" }]);
			await selectText(page, [0, 0], [0, 3]);
			await helpButton(page).click();
			await expect(help(page)).toBeVisible();
			const readModal = () =>
				page.evaluate(
					() =>
						(
							window as unknown as {
								__canvasHandle: {
									interaction: { getStatus: () => { modal: unknown } };
								};
							}
						).__canvasHandle.interaction.getStatus().modal,
				);
			expect(await readModal()).toBe("shortcutHelp");
			await page.keyboard.press("Space");
			await page.keyboard.press("Backspace");
			await page.keyboard.type("x");
			expect(await readCommittedTexts(page)).toEqual([]);
			await close(page);
			await expect(help(page)).toHaveCount(0);
			await flushFrames(page);
			expect(await readModal()).toBeNull();
			await expect(pageText(page)).toBeFocused();
			expect(await readSelectedText(page)).toBe("one");
			await page.keyboard.press("Backspace");
			expect(await readCommittedTexts(page)).toEqual([["", "two"]]);
		});
	}

	test("is not opened by the letter that opens a canvas's", async ({
		page,
	}) => {
		await openPage(page, [{ text: "" }]);
		await page.keyboard.type("?");
		await expect(help(page)).toHaveCount(0);
		expect(await readShownTexts(page)).toEqual(["?"]);
		await expect(pageTextMenu(page)).toHaveCount(0);
	});
});
