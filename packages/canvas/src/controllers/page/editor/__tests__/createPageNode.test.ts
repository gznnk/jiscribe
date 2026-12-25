import { describe, expect, it } from "vitest";

import {
	createFileOfBlocks,
	createParagraph,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import { createPageNode } from "../createPageNode";

describe("createPageNode", () => {
	it("stacks the blocks of the page in their order", () => {
		const { children } = createPageNode(
			createFileOfBlocks([
				createParagraph("p1", { kind: "title" }),
				createUnknownBlock("x1", "futureChart"),
				createParagraph("c1", { kind: "code" }),
			]),
		);
		expect(children.map(({ type }) => type.name)).toEqual([
			"paragraph",
			"unknownBlock",
			"codeBlock",
		]);
	});

	it("keeps the node of a paragraph the next version of the page shares", () => {
		const kept = createParagraph("p1", { text: "kept" });
		const page = createPageNode(createFileOfBlocks([kept]));
		const nextPage = createPageNode(
			createFileOfBlocks([createParagraph("p0"), kept]),
		);
		expect(nextPage.child(1)).toBe(page.child(0));
	});

	it("holds what the page and its file say beside the blocks, headingNumbers left out as false", () => {
		const file = createFileOfBlocks([createParagraph("p1")]);
		const attrs = {
			headingNumbers: false,
			pageId: "page",
			pageMeta: null,
			fileMeta: null,
			background: null,
			view: null,
		};
		expect(createPageNode(file).attrs).toEqual(attrs);

		const background = "#fef3c7";
		const numberedFile = createFileOfBlocks([], { headingNumbers: true });
		expect(createPageNode({ ...numberedFile, background }).attrs).toEqual({
			...attrs,
			headingNumbers: true,
			background,
		});
	});

	it("shows one empty paragraph without an id where the page has no block", () => {
		const page = createPageNode(createFileOfBlocks([]));
		expect(page.childCount).toBe(1);
		expect(page.child(0).content.size).toBe(0);
		expect(page.child(0).attrs.id).toBeNull();
	});
});
