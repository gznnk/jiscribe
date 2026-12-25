import type { Attrs, Node } from "prosemirror-model";
import { Fragment, Slice } from "prosemirror-model";
import { describe, expect, it } from "vitest";

import { createUnknownBlock } from "../../../__tests__/support/createPageDoc";
import { createRunMarks } from "../../createRunMarks";
import { pageSchema } from "../../pageSchema";
import { cleanPastedSlice } from "../cleanPastedSlice";

/** Every value the parser refuses a file for, or a browser draws nothing by. */

const { paragraph, codeBlock, unknownBlock, hardBreak, doc } = pageSchema.nodes;

const isColor = (value: unknown) => value === "#ff0000";
const clean = (...nodes: Node[]) =>
	cleanPastedSlice(new Slice(Fragment.from(nodes), 0, 0), isColor);
const cleanAttrs = (attrs: Attrs) =>
	clean(paragraph.create(attrs, pageSchema.text("x"))).content.firstChild!
		.attrs;
const cleanMarks = (style: Parameters<typeof createRunMarks>[0]) => {
	const { content } = clean(
		paragraph.create(null, pageSchema.text("x", createRunMarks(style))),
	);
	expect(content.firstChild!.textContent).toBe("x");
	return Object.fromEntries(
		content.firstChild!.firstChild!.marks.map(({ type, attrs }) => [
			type.name,
			attrs.value,
		]),
	);
};

describe("cleanPastedSlice", () => {
	it.each<[unknown, string]>([
		["heading2", "heading2"],
		["poem", "body"],
		["code", "body"],
		["toString", "body"],
		[null, "body"],
		[["title"], "body"],
	])("takes the kind %j as %s", (kind, cleanKind) => {
		expect(cleanAttrs({ kind }).kind).toBe(cleanKind);
	});

	it.each<[string, unknown, number]>([
		["bullet", 8, 8],
		["numbered", "3", 3],
		["bullet", 9, 8],
		["bullet", -1, 0],
		["bullet", 1.5, 0],
		["bullet", Number.NaN, 0],
		["bullet", { deep: 1 }, 0],
		["quote", 2, 0],
	])("takes the level of a %s, %j, as %i", (kind, listLevel, cleanLevel) => {
		expect(cleanAttrs({ kind, listLevel }).listLevel).toBe(cleanLevel);
	});

	it.each<[unknown, string | null]>([
		["p1", "p1"],
		["", null],
		["toString", null],
		["__proto__", null],
		[7, null],
		[["a"], null],
	])("takes the id %j as %j", (id, cleanId) => {
		expect(cleanAttrs({ id }).id).toBe(cleanId);
		expect(clean(codeBlock.create({ id })).content.firstChild!.attrs.id).toBe(
			cleanId,
		);
	});

	it("takes no `meta`", () => {
		const meta = { note: 1 };
		expect(cleanAttrs({ meta }).meta).toBeNull();
		expect(
			clean(codeBlock.create({ meta })).content.firstChild!.attrs.meta,
		).toBeNull();
	});

	it("takes the marks a run may hold", () => {
		const style = {
			fontWeight: "bold",
			fontStyle: "italic",
			textDecoration: "line-through",
			code: true,
			highlight: "#ff0000",
			fontColor: "auto",
			link: "https://example.com/",
		};
		expect(cleanMarks(style)).toEqual(style);
	});

	it.each([
		{ fontColor: "no-such-color" },
		{ highlight: "auto" },
		{ highlight: "url(https://example.com/x)" },
		{ highlight: 3 },
		{ fontWeight: "bold;x:y" },
		{ fontStyle: null },
		{ textDecoration: "url(https://example.com/x)" },
		{ code: "yes" },
		{ code: false },
		{ link: "javascript:alert(1)" },
		{ link: "/a" },
		{ link: ["https://example.com/"] },
	])("drops the mark %j and leaves its text", (style) => {
		expect(cleanMarks(style)).toEqual({});
	});

	it("takes paragraphs out of whatever wraps them, and text out of none", () => {
		const { content, openStart, openEnd } = clean(
			pageSchema.text("a"),
			hardBreak.create(),
			pageSchema.text("b"),
			doc.create(null, [
				paragraph.create({ kind: "poem" }, pageSchema.text("c")),
				doc.create(null, codeBlock.create(null, pageSchema.text("d\ne"))),
				unknownBlock.create({ object: createUnknownBlock("x", "chart") }),
			]),
			pageSchema.text("f"),
		);
		expect([openStart, openEnd]).toEqual([0, 0]);
		expect(content.content.map(String)).toEqual([
			'paragraph("a", hardBreak, "b")',
			'paragraph("c")',
			'codeBlock("d\\ne")',
			'paragraph("f")',
		]);
	});

	it("makes line breaks of those among the characters of a paragraph", () => {
		expect(
			clean(paragraph.create(null, pageSchema.text("a\nb"))).content.toString(),
		).toBe('<paragraph("a", hardBreak, "b")>');
	});
});
