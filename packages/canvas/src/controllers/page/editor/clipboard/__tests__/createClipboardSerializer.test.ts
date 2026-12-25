// @vitest-environment jsdom

import type { ObjectDoc, TextRun } from "@jiscribe/doc";
import { Slice } from "prosemirror-model";
import { describe, expect, it } from "vitest";

import {
	createFileOfBlocks,
	createUnknownBlock,
} from "../../../__tests__/support/createPageDoc";
import { paragraphOf } from "../../__tests__/support/pageStates";
import { createPageNode } from "../../createPageNode";
import { createClipboardSerializer } from "../createClipboardSerializer";
import { serializeSliceText } from "../serializeSliceText";

/** What other programs are given, and what a page finds in it again besides. */

const contentOf = (...blocks: ObjectDoc[]) =>
	createPageNode(createFileOfBlocks(blocks)).content;

const htmlOf = (...blocks: ObjectDoc[]): string => {
	const container = document.createElement("div");
	container.append(
		createClipboardSerializer().serializeFragment(contentOf(...blocks)),
	);
	return container.innerHTML;
};

/** The tags alone, without what is for a page. */
const plainHtmlOf = (...blocks: ObjectDoc[]): string =>
	htmlOf(...blocks).replace(/ data-jiscribe-[a-z]+="[^"]*"/g, "");

const runs = (...styles: Omit<TextRun, "text">[]) =>
	paragraphOf(
		"body",
		"a",
		styles.map((style, index) => ({ text: String(index), ...style })),
	);

describe("createClipboardSerializer", () => {
	it("writes each kind as the tag other programs know it by", () => {
		expect(
			plainHtmlOf(
				paragraphOf("title", "a", "t"),
				paragraphOf("heading1", "b", "1"),
				paragraphOf("heading2", "c", "2"),
				paragraphOf("heading3", "d", "3"),
				paragraphOf("body", "e", "x\ny"),
				paragraphOf("quote", "f", "q"),
				paragraphOf("quote", "g", "r"),
				paragraphOf("code", "h", " if\n\n<b>"),
				paragraphOf("body", "i"),
			),
		).toBe(
			"<h1>t</h1><h1>1</h1><h2>2</h2><h3>3</h3><p>x<br>y</p>" +
				"<blockquote><p>q</p><p>r</p></blockquote>" +
				"<pre><code> if\n\n&lt;b&gt;</code></pre><p></p>",
		);
	});

	it("says in attributes which paragraph it is and of what kind", () => {
		expect(htmlOf(paragraphOf("title", "a", "t"))).toBe(
			'<h1 data-jiscribe-kind="title" data-jiscribe-id="a">t</h1>',
		);
	});

	it("nests lists by level, over levels passed over and back", () => {
		expect(
			plainHtmlOf(
				paragraphOf("bullet", "a", "0"),
				paragraphOf("bullet", "b", "2", 2),
				paragraphOf("numbered", "c", "2n", 2),
				paragraphOf("bullet", "d", "1", 1),
				paragraphOf("bullet", "e", "0b"),
				paragraphOf("numbered", "f", "0n"),
				paragraphOf("body", "g", "x"),
				paragraphOf("numbered", "h", "1n", 1),
			),
		).toBe(
			"<ul><li>0<ul><ul><li>2</li></ul><ol><li>2n</li></ol><li>1</li></ul></li><li>0b</li></ul>" +
				"<ol><li>0n</li></ol><p>x</p><ol><ol><li>1n</li></ol></ol>",
		);
	});

	it("writes each format as its tag, and what no tag says as CSS", () => {
		expect(
			plainHtmlOf(
				runs(
					{ fontWeight: "bold" },
					{ fontWeight: "normal" },
					{ fontStyle: "italic" },
					{ fontStyle: "normal" },
					{ textDecoration: "underline line-through" },
					{ textDecoration: "underline" },
					{ code: true },
					{ highlight: "#ffff00" },
					{ fontColor: "#ff0000" },
					{ fontColor: "auto" },
					{ link: "https://example.com/?a=1&b" },
				),
			),
		).toBe(
			"<p><strong>0</strong>" +
				'<span style="font-weight: normal;">1</span>' +
				"<em>2</em>" +
				'<span style="font-style: normal;">3</span>' +
				"<s>4</s>" +
				'<span style="text-decoration: underline;">5</span>' +
				"<code>6</code>" +
				'<mark style="background-color: rgb(255, 255, 0);">7</mark>' +
				'<span style="color: rgb(255, 0, 0);">8</span>' +
				"<span>9</span>" +
				'<a href="https://example.com/?a=1&amp;b">10</a></p>',
		);
	});

	it("says the exact value of a format in attributes", () => {
		expect(htmlOf(runs({ fontWeight: "650" }))).toContain(
			'<strong data-jiscribe-style="fontWeight" data-jiscribe-value="650">0</strong>',
		);
	});

	it("leaves out blocks of an unknown type, which part what is around them", () => {
		expect(
			plainHtmlOf(
				paragraphOf("bullet", "a", "1"),
				createUnknownBlock("x", "chart"),
				paragraphOf("bullet", "b", "2"),
			),
		).toBe("<ul><li>1</li></ul><ul><li>2</li></ul>");
	});
});

describe("serializeSliceText", () => {
	it("gives a line for each paragraph, with the line breaks in it", () => {
		expect(
			serializeSliceText(
				new Slice(
					contentOf(
						paragraphOf("bullet", "a", "1"),
						createUnknownBlock("x", "chart"),
						paragraphOf("body", "b", "2\n3"),
						paragraphOf("body", "c"),
						paragraphOf("code", "d", "4\n\n5"),
					),
					0,
					0,
				),
			),
		).toBe("1\n2\n3\n\n4\n\n5");
	});
});
