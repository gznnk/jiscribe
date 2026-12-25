// @vitest-environment jsdom

import { DOMParser, DOMSerializer } from "prosemirror-model";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { stubCssColorSupport } from "../../../../foundation/color/__tests__/support/stubCssColorSupport";
import {
	createPageDoc,
	createParagraph,
} from "../../__tests__/support/createPageDoc";
import { createPageNode } from "../createPageNode";
import { pageSchema } from "../pageSchema";

/**
 * What the elements of a page are read back as. Any of them may be a browser's, so a
 * value the parser would refuse a file for must not come through.
 */

beforeEach(stubCssColorSupport);

afterEach(() => {
	vi.unstubAllGlobals();
});

const readBack = (html: string) => {
	const container = document.createElement("div");
	container.innerHTML = html;
	return DOMParser.fromSchema(pageSchema).parse(container);
};

/** The value of each mark on the first characters of a paragraph around them. */
const readMarks = (html: string) =>
	Object.fromEntries(
		readBack(`<p>${html}</p>`)
			.child(0)
			.child(0)
			.marks.map((mark) => [mark.type.name, mark.attrs.value]),
	);

describe("pageSchema: reading an element back", () => {
	it("reads what it drew as what it drew it from", () => {
		// Without ids, which no element carries.
		const paragraph = (fields: Parameters<typeof createParagraph>[1]) =>
			createParagraph(null as never, fields);
		const page = createPageNode(
			createPageDoc([
				paragraph({ kind: "title", text: "Title" }),
				paragraph({ kind: "heading2", text: "Heading" }),
				paragraph({ kind: "bullet", listLevel: 3, text: "item" }),
				paragraph({ kind: "quote", text: "one\n two " }),
				paragraph({ kind: "code", text: "  a\n\nb" }),
				paragraph({
					text: [
						{ text: "a", fontWeight: "bold", fontColor: "auto" },
						{ text: "b", fontStyle: "italic", code: true },
						{ text: "c", textDecoration: "line-through" },
						{ text: "d", highlight: "#ffff00", link: "https://example.com/" },
					],
				}),
			]),
			() => createParagraph("unused"),
		);
		const container = document.createElement("div");
		container.append(
			DOMSerializer.fromSchema(pageSchema).serializeFragment(page.content),
		);
		expect(
			DOMParser.fromSchema(pageSchema)
				.parse(container, { preserveWhitespace: "full" })
				.eq(page),
		).toBe(true);
	});

	it.each([
		["no kind", "<p>x</p>"],
		["an unknown kind", '<p data-paragraph-kind="poem">x</p>'],
		["the kind of a block of code", '<h2 data-paragraph-kind="code">x</h2>'],
	])("reads an element with %s as body text", (_kind, html) => {
		expect(readBack(html).child(0).attrs.kind).toBe("body");
	});

	it.each([
		["9", 8],
		["-1", 0],
		["1.5", 0],
		["deep", 0],
	])("reads the level %s as %i", (written, level) => {
		const [item] = readBack(
			`<p data-paragraph-kind="bullet" data-list-level="${written}">x</p>`,
		).children;
		expect(item.attrs.listLevel).toBe(level);
	});

	it("takes the value of a mark only where a run may hold it", () => {
		const spanOf = (field: string, value: string) =>
			`<span data-run-style="${field}" data-run-value="${value}">x</span>`;
		expect(readMarks(spanOf("fontColor", "#ff0000"))).toEqual({
			fontColor: "#ff0000",
		});
		expect(readMarks(spanOf("fontColor", "auto"))).toEqual({
			fontColor: "auto",
		});
		expect(readMarks(spanOf("code", "true"))).toEqual({ code: true });

		expect(readMarks(spanOf("fontColor", "no-such-color"))).toEqual({});
		expect(readMarks(spanOf("highlight", "auto"))).toEqual({});
		expect(readMarks(spanOf("highlight", "red;x:y"))).toEqual({});
		expect(readMarks(spanOf("code", "yes"))).toEqual({});
		expect(readMarks(spanOf("fontStyle", "italic;x:y"))).toEqual({});
		expect(readMarks('<span data-run-style="fontWeight">x</span>')).toEqual({});
	});

	it("takes a link only where it may be opened", () => {
		expect(readMarks('<a href="https://example.com/">x</a>')).toEqual({
			link: "https://example.com/",
		});
		expect(readMarks('<a href="javascript:alert(1)">x</a>')).toEqual({});
	});

	it("reads no unknown block, whose contents no element says", () => {
		const { children } = readBack(
			'<p>x</p><div data-unknown-type="futureChart"></div>',
		);
		expect(children.map(({ type }) => type.name)).toEqual(["paragraph"]);
	});
});
