// Writing on the page document the viewer shows, with a keyboard or an input method.

import type { CDPSession, Locator, Page } from "@playwright/test";

/** The text of the page document on display, which is what has the focus as it is written */
export const pageText = (page: Page): Locator =>
	page.getByRole("textbox", { name: "Document" });

/**
 * Puts the caret into a paragraph that says something.
 *
 * @param page The viewer page
 * @param blockIndex Which block, counted from the top
 * @param side Before the first letter, or behind the last
 */
export async function putCaret(
	page: Page,
	blockIndex: number,
	side: "start" | "end" = "end",
): Promise<void> {
	await pageText(page).locator("> *").nth(blockIndex).click();
	await page.keyboard.press(side === "start" ? "Home" : "End");
}

/** An input method, through the browser's own way in for one. */
export class ImeDriver {
	private constructor(private readonly client: CDPSession) {}

	static async create(page: Page): Promise<ImeDriver> {
		return new ImeDriver(await page.context().newCDPSession(page));
	}

	/** Shows a word being composed, in place of the one shown before. */
	async compose(text: string): Promise<void> {
		await this.client.send("Input.imeSetComposition", {
			text,
			selectionStart: text.length,
			selectionEnd: text.length,
		});
	}

	/** Ends the composition with a word, the one shown or another. */
	async confirm(text: string): Promise<void> {
		await this.client.send("Input.insertText", { text });
	}
}
