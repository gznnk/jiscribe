import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { MAX_LIST_LEVEL, ParagraphKinds } from "@jiscribe/doc";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";

import { readDrawingGuide } from "../guides";
import { validateDoc } from "../validateDoc";

// The published schema and the parser each tell a page document from a drawing on
// their own, so every rule of a page is put to both: an editor reports by the first,
// and the file opens by the second.

const require = createRequire(import.meta.url);

const validateBySchema = new Ajv2020({ strict: false }).compile(
	JSON.parse(
		readFileSync(require.resolve("@jiscribe/doc-schema/schema"), "utf8"),
	),
);

/** Whether the parser takes the document without a remark, a warning included. */
const parserTakes = (doc: unknown): boolean =>
	validateDoc(JSON.stringify(doc)).diagnostics.length === 0;

const file = (...root: unknown[]) => ({ version: 1, root });

const paragraph = (fields: Record<string, unknown> = {}) => ({
	id: "p1",
	type: "paragraph",
	...fields,
});

const page = (
	children: unknown = [paragraph()],
	fields: Record<string, unknown> = {},
) => ({ id: "body", type: "page", ...fields, children });

const rect = { id: "r1", type: "rect", x: 0, y: 0, width: 100, height: 60 };

/** A group of two shapes, which is the fewest it may hold, and of whatever is added. */
const group = (...added: unknown[]) => ({
	id: "g1",
	type: "group",
	children: [rect, { ...rect, id: "r2" }, ...added],
});

const canvas = (...root: unknown[]) => ({
	id: "c1",
	type: "canvas",
	x: 0,
	y: 0,
	width: 400,
	height: 300,
	doc: { version: 1, root },
});

const readFixture = (name: string): unknown =>
	JSON.parse(
		readFileSync(
			fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)),
			"utf8",
		),
	);

describe("the published schema's page document", () => {
	it.each<[string, unknown]>([
		["a page", file(page())],
		["a page with nothing on it", file(page([]))],
		[
			"every kind of paragraph",
			file(
				page(
					ParagraphKinds.map((kind, index) =>
						paragraph({ id: `p${index}`, kind, text: kind }),
					),
				),
			),
		],
		[
			"the deepest item of a list",
			file(page([paragraph({ kind: "bullet", listLevel: MAX_LIST_LEVEL })])),
		],
		[
			"runs carrying every style a paragraph's run may have",
			file(
				page([
					paragraph({
						text: [
							{
								text: "a",
								fontColor: "#ff0000",
								fontWeight: "bold",
								fontStyle: "italic",
								textDecoration: "underline",
								link: "https://example.com",
								highlight: "#ffff00",
								code: true,
							},
						],
					}),
				]),
			),
		],
		[
			"the settings of the page and of the document",
			{
				version: 1,
				background: "#fffef8",
				view: { open: "fit-width" },
				root: [page([], { headingNumbers: true, meta: { name: "Notes" } })],
			},
		],
	])("takes %s, as the parser does", (_, doc) => {
		expect(validateBySchema(doc)).toBe(true);
		expect(parserTakes(doc)).toBe(true);
	});

	it.each<[string, unknown]>([
		["a page beside a shape", file(page(), rect)],
		["a page after a shape", file(rect, page())],
		["two pages", file(page([]), { ...page([]), id: "body2" })],
		["a page in a group", file(group(page()))],
		["a page in the document of a canvas", file(canvas(page()))],
		["a page in a page", file(page([{ ...page([]), id: "body2" }]))],
		["a paragraph at the root", file(paragraph())],
		["a paragraph in a group", file(group(paragraph()))],
		["a shape in a page", file(page([rect]))],
		["a group in a page", file(page([group()]))],
		["a page without `children`", file({ id: "body", type: "page" })],
		["`children` that are no list", file(page("text"))],
		["`headingNumbers` as text", file(page([], { headingNumbers: "true" }))],
		["a kind there is not", file(page([paragraph({ kind: "callout" })]))],
		["a kind that is no text", file(page([paragraph({ kind: 1 })]))],
		[
			"an item deeper than the deepest",
			file(
				page([paragraph({ kind: "bullet", listLevel: MAX_LIST_LEVEL + 1 })]),
			),
		],
		[
			"an item above the outermost",
			file(page([paragraph({ kind: "bullet", listLevel: -1 })])),
		],
		[
			"an item between two levels",
			file(page([paragraph({ kind: "bullet", listLevel: 0.5 })])),
		],
		[
			"a size on a paragraph's run",
			file(page([paragraph({ text: [{ text: "a", fontSize: 20 }] })])),
		],
		[
			"a family on a paragraph's run",
			file(page([paragraph({ text: [{ text: "a", fontFamily: "mono" }] })])),
		],
		["a position on a page", file(page([], { x: 0 }))],
		["a size on a paragraph", file(page([paragraph({ fontSize: 20 })]))],
	])("refuses %s, where the parser remarks on it", (_, doc) => {
		expect(validateBySchema(doc)).toBe(false);
		expect(parserTakes(doc)).toBe(false);
	});

	it.each<[string, unknown]>([
		["a document holding nothing", file()],
		["shapes and a group", file({ ...rect, id: "r3" }, group())],
		["a canvas holding shapes", file(canvas(rect))],
		["the shapes of the fixtures", readFixture("fitting.jis.json")],
	])("goes on taking a drawing: %s", (_, doc) => {
		expect(validateBySchema(doc)).toBe(true);
		expect(parserTakes(doc)).toBe(true);
	});

	it("goes on refusing what is no shape at the root of a drawing", () => {
		expect(validateBySchema(file({ ...rect, type: "rectangle" }))).toBe(false);
		expect(validateBySchema(file({ ...rect, width: "wide" }))).toBe(false);
		expect(validateBySchema(file("rect"))).toBe(false);
		expect(validateBySchema(file({ id: "r1" }))).toBe(false);
	});
});

describe("the guides' tables of shapes", () => {
	it.each([
		["drawing", "## Object quick reference"],
		["json-format", "## Geometry by type"],
	] as const)(
		"list neither type of a page document, which has no box to give: %s",
		(guide, heading) => {
			const table = readDrawingGuide(guide)
				.split(`\n${heading}\n`)[1]
				.split("\n## ")[0];
			expect(table).toContain("| `rect`");
			expect(table).not.toMatch(/\| `(page|paragraph)`/);
		},
	);
});

describe("the guide's example of a document of text", () => {
	it("is one the schema and the parser both take", () => {
		const section = readDrawingGuide("json-format").split(
			"### A document of text (`page`)",
		)[1];
		const example = JSON.parse(/```json\n([\s\S]*?)```/.exec(section)![1]);
		expect(example.root[0].type).toBe("page");
		expect(validateBySchema(example)).toBe(true);
		expect(parserTakes(example)).toBe(true);
	});
});
