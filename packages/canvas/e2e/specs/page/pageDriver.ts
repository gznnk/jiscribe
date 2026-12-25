import type { ParagraphDoc } from "@jiscribe/doc";
import { readPage } from "@jiscribe/doc";
import type { CDPSession, Locator, Page } from "@playwright/test";

import type { CanvasHandle } from "../../../src";
import { flushFrames } from "../../support/cdpTouch";
import { readHarnessReports } from "../../support/openHarness";

/** The global mountPluginHarness publishes the default page's handle on. */
export type HandleWindow = { __canvasHandle: CanvasHandle };

/** The text of a page being edited. */
export const pageText = (page: Page): Locator =>
	page.getByRole("textbox", { name: "Document" });

/** The frame around it, where the Tab key stops. */
export const pageFrame = (page: Page): Locator =>
	page.locator('[data-canvas-screen="page"]');

/** What the page scrolls in. */
export const pageScroller = (page: Page): Locator =>
	pageFrame(page).locator("> :first-child");

const readTextOf = ({ text = "" }: ParagraphDoc): string =>
	typeof text === "string" ? text : text.map((run) => run.text).join("");

/** What each block says on screen; a block of an unknown type its type. */
export const readShownTexts = (page: Page): Promise<string[]> =>
	pageText(page)
		.locator("> *")
		.evaluateAll((elements) =>
			elements.map(
				(element) =>
					element.getAttribute("data-unknown-type") ??
					(element as HTMLElement).innerText.replace(/\n$/, ""),
			),
		);

/** What each block says in every document handed over so far. */
export const readCommittedTexts = async (page: Page): Promise<string[][]> =>
	(await readHarnessReports(page)).commits.map((file) =>
		readPage(file)!.children.map((block) =>
			block.type === "paragraph"
				? readTextOf(block as ParagraphDoc)
				: block.type,
		),
	);

/** The paragraphs of the document handed over last, without their ids. */
export const readCommittedParagraphs = async (
	page: Page,
): Promise<Omit<ParagraphDoc, "id" | "type">[]> => {
	const file = (await readHarnessReports(page)).commits.at(-1);
	return (file === undefined ? [] : readPage(file)!.children).map((block) => {
		const { id: _id, type: _type, ...paragraph } = block as ParagraphDoc;
		return paragraph;
	});
};

/** The button with the kind of the paragraphs, which opens the list of them. */
export const pageKindPicker = (page: Page): Locator =>
	page.getByTestId("page-kind-picker");

/** The menu over the selected text. */
export const pageTextMenu = (page: Page): Locator =>
	page.getByTestId("page-text-menu");

/** What is selected of the text. */
export const readSelectedText = (page: Page): Promise<string> =>
	page.evaluate(() => getSelection()!.toString());

/** Selects from one place in the text to another, or puts the caret at the one given. */
export const selectText = async (
	page: Page,
	anchor: [block: number, offset: number],
	head = anchor,
): Promise<void> => {
	await pageText(page).evaluate(
		(surface, places) => {
			(surface as HTMLElement).focus();
			const [from, to] = places.map(([block, offset]) => {
				const texts = document.createTreeWalker(
					surface.children[block],
					NodeFilter.SHOW_TEXT,
				);
				let rest = offset;
				while (texts.nextNode()) {
					const node = texts.currentNode as Text;
					if (rest <= node.length) {
						return [node, rest] as const;
					}
					rest -= node.length;
				}
				return [surface.children[block], 0] as const;
			});
			getSelection()!.setBaseAndExtent(from[0], from[1], to[0], to[1]);
		},
		[anchor, head] as const,
	);
	await flushFrames(page);
};

/** An input method, by the browser's own way in for one. */
export class ImeDriver {
	private constructor(
		private readonly page: Page,
		private readonly client: CDPSession,
	) {}

	static async create(page: Page): Promise<ImeDriver> {
		return new ImeDriver(page, await page.context().newCDPSession(page));
	}

	/** Shows a word being composed, in place of the one shown before; none by "". */
	async compose(text: string): Promise<void> {
		await this.client.send("Input.imeSetComposition", {
			text,
			selectionStart: text.length,
			selectionEnd: text.length,
		});
		await flushFrames(this.page);
	}

	/** Ends the composition with a word, the one shown or another. */
	async confirm(text: string): Promise<void> {
		await this.client.send("Input.insertText", { text });
		await flushFrames(this.page);
	}

	/** Ends it without a word. */
	async cancel(): Promise<void> {
		await this.compose("");
	}
}
