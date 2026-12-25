// @vitest-environment jsdom

import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { createCanvasParser, readPage } from "@jiscribe/doc";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubCssColorSupport } from "../../../../foundation/color/__tests__/support/stubCssColorSupport";
import { CANVAS_CLIPBOARD_TYPE } from "../../../utils/canvasClipboardMark";
import {
	createFileOfBlocks,
	createParagraph,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import type { PageEditor } from "../createPageEditor";
import { createPageEditor } from "../createPageEditor";

/**
 * The clipboard from one end to the other, ProseMirror's part in it included: what is
 * written by a copy and a cut, and what of a paste reaches the file.
 */

let container: HTMLElement;
let editor: PageEditor;
const onCommit = vi.fn<(file: CanvasDoc, key: string | null) => void>();

const open = (...blocks: ObjectDoc[]): void => {
	editor = createPageEditor({
		container,
		file: createFileOfBlocks(blocks),
		isViewOnly: false,
		label: "Document",
		onCommit,
		onSummaryChange: () => {},
		onInputLost: () => {},
		onHistoryRequest: () => false,
		onLinkRequest: () => {},
		onLeave: () => {},
	});
	// The browser copies what is selected on the web page.
	editor.focus();
};

const surface = () => container.querySelector<HTMLElement>(".ProseMirror")!;

type Clipboard = Record<string, string>;
const createClipboardData = (held: Clipboard) => ({
	getData: (type: string) => held[type] ?? "",
	setData: (type: string, value: string) => {
		held[type] = value;
	},
	clearData: () => {
		for (const type of Object.keys(held)) {
			delete held[type];
		}
	},
});
/** Has the page hear of a copy, a cut or a paste, and answers what the clipboard holds then. */
const send = (
	type: "copy" | "cut" | "paste",
	clipboard: Clipboard = { "text/plain": "before" },
) => {
	const event = Object.assign(
		new Event(type, { bubbles: true, cancelable: true }),
		{ clipboardData: createClipboardData(clipboard) },
	);
	surface().dispatchEvent(event);
	expect(event.defaultPrevented).toBe(true);
	return clipboard;
};
const paste = (html: string, text = "") =>
	send("paste", { "text/html": html, "text/plain": text });

const selectAll = () => {
	surface().dispatchEvent(
		new KeyboardEvent("keydown", {
			key: "a",
			code: "KeyA",
			ctrlKey: true,
			bubbles: true,
			cancelable: true,
		}),
	);
};

/** The blocks of the last document handed over, which the parser has to take back. */
const committedBlocks = (): ObjectDoc[] => {
	const file = onCommit.mock.lastCall![0];
	expect(createCanvasParser().parse(JSON.stringify(file))).toMatchObject({
		kind: "ok",
		warnings: [],
	});
	return readPage(file)!.children;
};
const committedTexts = () =>
	committedBlocks().map((block) => (block as { text?: unknown }).text);

const BLOCKS_OF_ALL_KINDS: ObjectDoc[] = [
	createParagraph("a", { kind: "title", text: "Title" }),
	createParagraph("b", {
		kind: "heading1",
		text: [{ text: "He" }, { text: "ad", fontWeight: "normal" }],
	}),
	createParagraph("c", { kind: "heading2", text: "x" }),
	createParagraph("d", { kind: "heading3", text: "x" }),
	createParagraph("e", {
		text: [
			{ text: " a  b\u00a0", fontWeight: "650" },
			{ text: "\n\n", fontStyle: "italic" },
			{ text: "c", textDecoration: "underline line-through", code: true },
			{ text: "d", highlight: "#ffff00", fontColor: "auto" },
			{ text: "e", fontColor: "#ff0000", link: "https://example.com/?a&b" },
			{ text: "\n" },
		],
	}),
	createParagraph("f"),
	createParagraph("g", { kind: "bullet", text: "0" }),
	createParagraph("h", { kind: "numbered", listLevel: 2, text: "2" }),
	createParagraph("i", { kind: "bullet", listLevel: 1 }),
	createParagraph("j", { kind: "bullet", listLevel: 8, text: "8" }),
	createParagraph("k", { kind: "quote", text: "one\n two " }),
	createParagraph("l", { kind: "quote" }),
	createParagraph("m", { kind: "code", text: "\n  a\n\n\u00a0b\t\n" }),
	createParagraph("n", { text: "end" }),
];

beforeEach(() => {
	container = document.createElement("div");
	document.body.append(container);
	stubCssColorSupport();
	// jsdom lays nothing out, and has no such methods for ProseMirror to scroll by.
	Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
	Range.prototype.getBoundingClientRect = () => new DOMRect();
	vi.clearAllMocks();
});

afterEach(() => {
	editor.destroy();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

describe("createPageEditor: copying", () => {
	it("writes the same by a copy and by a cut, and nothing of what is drawn on the page", () => {
		open(...BLOCKS_OF_ALL_KINDS);
		editor.select(["a"]);
		selectAll();
		const copied = send("copy");
		expect(onCommit).not.toHaveBeenCalled();
		expect(send("cut")).toEqual(copied);
		expect(committedTexts()).toEqual([undefined]);
		expect(copied["text/html"]).toMatch(/^<h1 data-jiscribe-kind="title"/);
		expect(copied["text/html"]).not.toMatch(
			/data-(paragraph|list|marker|selected|run)|unknown/,
		);
		expect(copied["text/plain"]).toMatch(/^Title\nHead\nx\nx\n/);
	});

	it("comes back as it was, with its ids where the page has none of them", () => {
		open(...BLOCKS_OF_ALL_KINDS);
		selectAll();
		const cut = send("cut");
		send("paste", cut);
		expect(committedBlocks()).toEqual(BLOCKS_OF_ALL_KINDS);
		expect(onCommit.mock.lastCall![1]).toBeNull();
	});

	it("leaves the clipboard alone for nothing but blocks of an unknown type, which a cut deletes", () => {
		open(createUnknownBlock("x", "chart"), createUnknownBlock("y", "chart"));
		const held = { "text/plain": "before" };
		expect(send("copy")).toEqual(held);
		selectAll();
		expect(send("copy")).toEqual(held);
		expect(send("cut")).toEqual(held);
		expect(committedTexts()).toEqual([undefined]);
	});
});

describe("createPageEditor: pasting HTML", () => {
	it("takes the HTML before the plain text, but in code", () => {
		open(createParagraph("a"));
		paste("<h1>one</h1><ul><li>two</li></ul>", "1\n2");
		expect(committedBlocks()).toMatchObject([
			{ id: "a", kind: "heading1", text: "one" },
			{ kind: "bullet", text: "two" },
		]);

		editor.destroy();
		open(createParagraph("a", { kind: "code", text: "x" }));
		paste("<p>one</p><p>two</p>", "  1\r\n\r\n2");
		expect(committedTexts()).toEqual(["  1\n\n2x"]);
		paste("<p>one</p><p>two</p>");
		expect(committedTexts()).toEqual(["  1\n\n2one\ntwox"]);
	});

	it("takes the plain text where nothing is left of the HTML", () => {
		open(createParagraph("a"));
		paste('<img src="x"><p>&nbsp;</p>', "one");
		expect(committedTexts()).toEqual(["one"]);
	});

	it("changes neither the page nor what is selected where nothing is left at all", () => {
		open(createParagraph("a", { text: "one" }));
		selectAll();
		paste('<img src="x">');
		paste('<p data-pm-slice="0 0 []"></p>');
		expect(onCommit).not.toHaveBeenCalled();
		expect(editor.readSelectedIds()).toEqual(["a"]);
	});

	it("takes no shapes of a canvas, whatever HTML is beside them", () => {
		open(createParagraph("a"));
		paste("<p>one</p>", JSON.stringify({ __type: CANVAS_CLIPBOARD_TYPE }));
		expect(onCommit).not.toHaveBeenCalled();
	});

	it("puts in at the end of the composition what was pasted during it", async () => {
		open(createParagraph("a"));
		surface().dispatchEvent(
			new CompositionEvent("compositionstart", { bubbles: true }),
		);
		paste("<h1>one</h1><p><b>two</b></p>", "text");
		expect(onCommit).not.toHaveBeenCalled();
		surface().dispatchEvent(
			new CompositionEvent("compositionend", { bubbles: true }),
		);
		await new Promise((resolve) => {
			setTimeout(resolve);
		});
		expect(committedBlocks()).toMatchObject([
			{ kind: "heading1", text: "one" },
			{ text: [{ text: "two", fontWeight: "bold" }] },
		]);
	});

	it.each([
		[
			"in our own attributes",
			'<h1 data-jiscribe-kind="poem" data-jiscribe-id="toString">1</h1>' +
				'<ul><li data-jiscribe-kind="bullet" data-jiscribe-id="">2</li></ul>' +
				'<p data-paragraph-kind="numbered" data-list-level="99">3</p>' +
				'<p data-jiscribe-kind="body" data-jiscribe-id="b"><span data-jiscribe-style="fontColor" data-jiscribe-value="red;x:y">4</span></p>' +
				'<p data-jiscribe-kind="body"><a href="javascript:alert(1)"><span data-jiscribe-style="__proto__" data-jiscribe-value="x">5</span></a></p>',
		],
		[
			"around a slice of ProseMirror's",
			`<p data-pm-slice='1 1 ["doc",null]'>1</p><p>2</p><p>3</p><p>4</p><p>5</p>`,
		],
		[
			"in the attributes of a paragraph of a slice of ProseMirror's",
			// The text of a paragraph, which the values of the attribute are laid around.
			`<p data-pm-slice='0 0 ["paragraph",{"id":"__proto__","kind":"poem","listLevel":99,"meta":{"a":1}}]'>1</p><p>2</p><p>3</p><p>4</p><p>5</p>`,
		],
		[
			"in a block of an unknown type",
			`<div data-pm-slice='0 0 ["unknownBlock",{"object":{"id":"x","type":"rect"}}]'><p>1</p><p>2</p><p>3</p><p>4</p><p>5</p></div>`,
		],
	])("writes no bad value to the file, %s", (_name, html) => {
		open(createParagraph("b", { text: "x" }));
		paste(html);
		const blocks = committedBlocks();
		expect(committedTexts()).toEqual(["1", "2", "3", "4", "5x"]);
		expect(new Set(blocks.map(({ id }) => id)).size).toBe(5);
		expect(JSON.stringify(blocks)).not.toMatch(
			/poem|toString|__proto__|meta|javascript|x:y|rect/,
		);
	});
});
