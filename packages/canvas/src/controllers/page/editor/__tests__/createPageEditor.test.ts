// @vitest-environment jsdom

import type { CanvasDoc, ParagraphDoc } from "@jiscribe/doc";
import { ParagraphKinds } from "@jiscribe/doc";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	createFileOfBlocks,
	createParagraph,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import type { PageEditor } from "../createPageEditor";
import { createPageEditor } from "../createPageEditor";

/** What the page is on screen: its elements, what is written on them and what is not. */

let container: HTMLElement;
let editor: PageEditor | null = null;

const showPage = (file: CanvasDoc, isViewOnly = false): PageEditor => {
	editor = createPageEditor({
		container,
		file,
		isViewOnly,
		label: "Document",
		onCommit: () => {},
		onSummaryChange: () => {},
		onInputLost: () => {},
		onHistoryRequest: () => false,
		onLinkRequest: () => undefined,
		onLeave: () => {},
	});
	return editor;
};

beforeEach(() => {
	container = document.createElement("div");
	document.body.append(container);
});

afterEach(() => {
	editor?.destroy();
	editor = null;
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

const blockElements = () => [
	...container.querySelector(".ProseMirror")!.children,
];

const markers = () =>
	blockElements().map((element) => element.getAttribute("data-marker"));

describe("createPageEditor: the elements", () => {
	it("draws each kind as the heading, paragraph or preformatted text it is", () => {
		showPage(
			createFileOfBlocks(
				ParagraphKinds.map((kind) => createParagraph(kind, { kind })),
			),
		);
		expect(
			blockElements().map((element) => [
				element.getAttribute("data-paragraph-kind"),
				element.tagName,
			]),
		).toEqual([
			["title", "H1"],
			["heading1", "H2"],
			["heading2", "H3"],
			["heading3", "H4"],
			["body", "P"],
			["bullet", "P"],
			["numbered", "P"],
			["quote", "P"],
			["code", "PRE"],
		]);
	});

	it("writes the level on a list item alone", () => {
		showPage(
			createFileOfBlocks([
				createParagraph("p1", { kind: "bullet", listLevel: 2 }),
				createParagraph("p2", { kind: "numbered" }),
				createParagraph("p3", { kind: "quote", listLevel: 2 }),
			]),
		);
		expect(
			blockElements().map((element) => element.getAttribute("data-list-level")),
		).toEqual(["2", "0", null]);
	});

	it("names the type of a block it does not know, in no text of the page", () => {
		showPage(createFileOfBlocks([createUnknownBlock("x1", "futureChart")]));
		const [box] = blockElements();
		expect(box.getAttribute("data-unknown-type")).toBe("futureChart");
		expect(box.textContent).toBe("");
	});

	it("shows one empty paragraph where the page has none", () => {
		showPage(createFileOfBlocks([]));
		expect(
			blockElements().map((element) =>
				element.getAttribute("data-paragraph-kind"),
			),
		).toEqual(["body"]);
	});

	it("shows a page where the browser makes no ids, as over plain http", () => {
		vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
			throw new Error("crypto.randomUUID is not a function");
		});
		const page = showPage(createFileOfBlocks([]));
		expect(blockElements()).toHaveLength(1);
		page.update(createFileOfBlocks([createParagraph("p1", { text: "one" })]));
		expect(blockElements()[0].textContent).toBe("one");
	});

	it("cannot be written in while it is only to be read", () => {
		showPage(createFileOfBlocks([createParagraph("p1")]), true);
		expect(
			container.querySelector(".ProseMirror")!.getAttribute("contenteditable"),
		).toBe("false");
	});
});

describe("createPageEditor: the runs", () => {
	const showRuns = (text: ParagraphDoc["text"]) => {
		showPage(createFileOfBlocks([createParagraph("p1", { text })]));
		return blockElements()[0];
	};

	it("draws a run's fields as the canvas does", () => {
		const paragraph = showRuns([
			{ text: "styled", fontWeight: "bold", textDecoration: "line-through" },
		]);
		const spans = [...paragraph.querySelectorAll("span")];
		expect(spans.map((span) => span.getAttribute("style"))).toEqual([
			"font-weight: bold;",
			"text-decoration: line-through;",
		]);
		expect(paragraph.textContent).toBe("styled");
	});

	it("puts the characters of a link in an anchor that opens a tab of its own", () => {
		const anchor = showRuns([
			{ text: "docs", link: "https://example.com/", code: true },
		]).querySelector("a")!;
		expect(anchor.getAttribute("href")).toBe("https://example.com/");
		expect(anchor.target).toBe("_blank");
		expect(anchor.rel).toBe("noopener noreferrer");
		expect(anchor.draggable).toBe(false);
		expect(anchor.style.textDecoration).toBe("underline");
		expect(anchor.childElementCount).toBe(0);
	});

	it("draws a link that may not be opened as text alone", () => {
		const paragraph = showRuns([{ text: "no", link: "javascript:alert(1)" }]);
		expect(paragraph.querySelector("a")).toBeNull();
		expect(paragraph.textContent).toBe("no");
	});

	it("draws a line break of a paragraph as one", () => {
		const paragraph = showRuns("one\ntwo");
		expect(paragraph.querySelectorAll("br")).toHaveLength(1);
	});
});

describe("createPageEditor: the markers", () => {
	it("writes marks and numbers on the elements, where no text of the page is", () => {
		showPage(
			createFileOfBlocks(
				[
					createParagraph("h1", { kind: "heading1", text: "Scope" }),
					createParagraph("h2", { kind: "heading2", text: "Goals" }),
					createParagraph("n1", { kind: "numbered", text: "first" }),
					createParagraph("n2", {
						kind: "numbered",
						listLevel: 1,
						text: "inner",
					}),
					createParagraph("n3", { kind: "numbered", text: "second" }),
					createParagraph("b1", { kind: "bullet", text: "point" }),
				],
				{ headingNumbers: true },
			),
		);
		expect(markers()).toEqual(["1.", "1.1", "1.", "a.", "2.", "•"]);
		expect(blockElements().map((element) => element.textContent)).toEqual([
			"Scope",
			"Goals",
			"first",
			"inner",
			"second",
			"point",
		]);
	});

	it("starts a list over behind a block it does not know and behind code", () => {
		showPage(
			createFileOfBlocks([
				createParagraph("n1", { kind: "numbered" }),
				createUnknownBlock("x1", "futureChart"),
				createParagraph("n2", { kind: "numbered" }),
				createParagraph("c1", { kind: "code" }),
				createParagraph("n3", { kind: "numbered" }),
			]),
		);
		expect(markers()).toEqual(["1.", null, "1.", null, "1."]);
	});

	it("numbers anew when the page changes", () => {
		const first = createParagraph("h1", { kind: "heading1" });
		const second = createParagraph("h2", { kind: "heading1" });
		const page = showPage(
			createFileOfBlocks([first, second], { headingNumbers: true }),
		);
		page.update(createFileOfBlocks([second], { headingNumbers: true }));
		expect(markers()).toEqual(["1."]);

		page.update(createFileOfBlocks([first, second], { headingNumbers: true }));
		expect(markers()).toEqual(["1.", "2."]);

		page.update(createFileOfBlocks([first, second]));
		expect(markers()).toEqual([null, null]);
	});
});

describe("createPageEditor: another version of the page", () => {
	it("leaves the elements of what did not change on screen", () => {
		const kept = createParagraph("p1", { text: "kept" });
		const page = showPage(
			createFileOfBlocks([kept, createParagraph("p2", { text: "old" })]),
		);
		const [keptElement] = blockElements();
		page.update(
			createFileOfBlocks([
				createParagraph("p0", { text: "added" }),
				kept,
				createParagraph("p2", { text: "new" }),
			]),
		);
		expect(blockElements().map((element) => element.textContent)).toEqual([
			"added",
			"kept",
			"new",
		]);
		expect(blockElements()[1]).toBe(keptElement);
	});

	it("answers readVersion with the same object until the page says something else", () => {
		const page = showPage(createFileOfBlocks([]));
		const version = page.readVersion();
		page.update(createFileOfBlocks([]));
		expect(page.readVersion()).toBe(version);

		page.update(createFileOfBlocks([createParagraph("p1", { text: "one" })]));
		expect(page.readVersion()).not.toBe(version);
	});

	it("takes the page off the screen", () => {
		showPage(createFileOfBlocks([createParagraph("p1")])).destroy();
		editor = null;
		expect(container.childElementCount).toBe(0);
	});
});
