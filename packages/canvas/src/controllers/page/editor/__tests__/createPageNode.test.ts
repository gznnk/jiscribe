import { describe, expect, it } from "vitest";

import {
	createPageDoc,
	createParagraph,
	createUnknownBlock,
} from "../../__tests__/support/createPageDoc";
import { createPageNode } from "../createPageNode";

describe("createPageNode", () => {
	it("stacks the blocks of the page in their order", () => {
		const { children } = createPageNode(
			createPageDoc([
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
		const page = createPageNode(createPageDoc([kept]));
		const nextPage = createPageNode(
			createPageDoc([createParagraph("p0"), kept]),
		);
		expect(nextPage.child(1)).toBe(page.child(0));
	});

	it("reads headingNumbers left out as false", () => {
		const page = createPageDoc([createParagraph("p1")]);
		const numberedPage = createPageDoc([createParagraph("p1")], {
			headingNumbers: true,
		});
		expect(createPageNode(page).attrs).toEqual({
			headingNumbers: false,
		});
		expect(createPageNode(numberedPage).attrs).toEqual({
			headingNumbers: true,
		});
	});

	it("shows one empty paragraph without an id where the page has no block", () => {
		const page = createPageNode(createPageDoc([]));
		expect(page.childCount).toBe(1);
		expect(page.child(0).content.size).toBe(0);
		expect(page.child(0).attrs.id).toBeNull();
	});
});
