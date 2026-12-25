import { describe, expect, it } from "vitest";

import type { ParagraphDoc } from "../../model/objects/primitives/ParagraphDoc";
import { ParagraphKinds } from "../../model/objects/primitives/ParagraphDoc";
import type { CanvasParseResult } from "../createCanvasParser";
import { createCanvasParser } from "../createCanvasParser";

// A file whose `root` is one `page` is a document of text. Where a page and a
// paragraph may sit is the parser's to say, being about the tree around them.

const page = (
	children: unknown,
	over: Record<string, unknown> = {},
): Record<string, unknown> => ({ id: "body", type: "page", ...over, children });

const paragraph = (
	id: string,
	over: Record<string, unknown> = {},
): Record<string, unknown> => ({ id, type: "paragraph", ...over });

const rect = (id: string, over: Record<string, unknown> = {}) => ({
	id,
	type: "rect",
	x: 0,
	y: 0,
	width: 10,
	height: 10,
	...over,
});

const group = (id: string, children: unknown[]) => ({
	id,
	type: "group",
	children,
});

const nestedCanvas = (id: string, root: unknown[]) => ({
	id,
	type: "canvas",
	x: 0,
	y: 0,
	width: 400,
	height: 260,
	doc: { version: 1, root },
});

const file = (root: unknown[], over: Record<string, unknown> = {}) => ({
	version: 1,
	...over,
	root,
});

const parse = (doc: unknown): CanvasParseResult =>
	createCanvasParser().parse(JSON.stringify(doc));

/** The diagnostics of a refused file, as the three things a person finds the object by. */
const errorsOf = (doc: unknown) => {
	const result = parse(doc);
	return result.kind === "structure-error" || result.kind === "semantic-error"
		? result.diagnostics.map(({ path, id, message }) => ({ path, id, message }))
		: [];
};

/** The warnings of a file that opens, as path and message. */
const warningsOf = (doc: unknown) => {
	const result = parse(doc);
	return result.kind === "ok"
		? result.warnings.map(({ path, message }) => ({ path, message }))
		: [];
};

describe("parse: a page document", () => {
	it("gives back every kind of paragraph as it was written, key for key", () => {
		const doc = file(
			[
				page(
					[
						...ParagraphKinds.map((kind) =>
							paragraph(`p-${kind}`, { kind, text: `a ${kind}` }),
						),
						paragraph("p-empty"),
						paragraph("p-deep", {
							meta: { name: "Deepest", owner: "host-key" },
							kind: "numbered",
							listLevel: 8,
							text: [
								{ text: "plain " },
								{
									text: "styled",
									fontColor: "#c62828",
									fontWeight: "bold",
									fontStyle: "italic",
									textDecoration: "underline",
									link: "https://example.com",
									highlight: "#ffff00",
									code: true,
								},
							],
						}),
					],
					{ meta: { name: "Spec" }, headingNumbers: true },
				),
			],
			{
				meta: { name: "Order service" },
				background: "#fffef8",
				view: { padding: { top: 20 }, open: "fit-all" },
			},
		);

		const result = parse(doc);

		expect(result).toEqual({ kind: "ok", doc, warnings: [] });
		expect(result.kind === "ok" && JSON.stringify(result.doc)).toBe(
			JSON.stringify(doc),
		);
	});

	it("takes a page nothing has been written on, and one of a single paragraph", () => {
		for (const children of [[], [paragraph("p1")]]) {
			const doc = file([page(children)]);
			expect(parse(doc)).toEqual({ kind: "ok", doc, warnings: [] });
		}
	});

	it("keeps a block of a type it does not know where it stands, whatever that holds", () => {
		const doc = file([
			page([
				paragraph("p1", { text: "above" }),
				{ id: "t1", type: "docTable", rows: [["a", 1]], kind: "wide" },
				paragraph("p2", { text: "below" }),
			]),
		]);

		const result = parse(doc);

		expect(result).toMatchObject({ kind: "ok", doc });
		expect(warningsOf(doc)).toEqual([
			{
				path: "root[0].children[1].type",
				message:
					'Object type "docTable" is not a type this build knows: the object is kept as it is but not drawn.',
			},
		]);
	});

	it("keeps what is written out though it says what is read anyway, or nothing reads it", () => {
		const doc = file([
			page(
				[
					paragraph("p1", { kind: "body", listLevel: 0, text: "" }),
					paragraph("p2", { kind: "heading1", listLevel: 3 }),
					paragraph("p3", {
						kind: "code",
						text: [{ text: "a = 1", fontWeight: "bold" }],
					}),
				],
				{ headingNumbers: false },
			),
		]);

		expect(parse(doc)).toEqual({ kind: "ok", doc, warnings: [] });
	});

	it("takes a key named __proto__ for an unknown one at every level, not for what the object inherits", () => {
		// Written as text: in an object literal the name sets the prototype.
		const inheritable =
			'"textAlign": "a value of a newer build", "__proto__": { "fontFamily": "x; y: z", "kind": "code", "listLevel": 99 }';
		const result = createCanvasParser().parse(`{
			"version": 1,
			"root": [{
				"id": "body", "type": "page", ${inheritable},
				"children": [{
					"id": "p1", "type": "paragraph", ${inheritable},
					"text": [{ "text": "a", ${inheritable} }]
				}]
			}]
		}`);

		expect(result).toMatchObject({
			kind: "ok",
			doc: file([page([paragraph("p1", { text: [{ text: "a" }] })])]),
		});
		const [body] = result.kind === "ok" ? result.doc.root : [];
		const [first] = (body as unknown as { children: ParagraphDoc[] }).children;
		const [run] = first.text as object[];
		for (const value of [body, first, run]) {
			expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
		}
	});

	it("holds the ids of the paragraphs to the rule every id is held to", () => {
		expect(parse(file([page([paragraph("p1"), paragraph("p1")])])).kind).toBe(
			"semantic-error",
		);
	});
});

describe("parse: where a page may sit", () => {
	it("refuses a page beside other entries, naming the ones to remove by id", () => {
		expect(errorsOf(file([rect("rect-1"), page([]), rect("rect-2")]))).toEqual([
			{
				path: "root[1]",
				id: "body",
				message:
					'a page must be the only entry of the file\'s own \'root\': remove "rect-1", "rect-2"',
			},
		]);
	});

	it("names ten of them at most and counts the rest", () => {
		const shapes = (count: number) =>
			Array.from({ length: count }, (_, i) => rect(`r${i + 1}`));
		const tenIds =
			'"r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10"';

		expect(errorsOf(file([page([]), ...shapes(10)]))[0].message).toBe(
			`a page must be the only entry of the file's own 'root': remove ${tenIds}`,
		);
		expect(errorsOf(file([page([]), ...shapes(13)]))[0].message).toBe(
			`a page must be the only entry of the file's own 'root': remove ${tenIds} and 3 more`,
		);
	});

	it("names an entry without a usable id by its place", () => {
		const messages = errorsOf(
			file([page([]), rect(""), "text", rect("r1")]),
		).map(({ message }) => message);

		expect(messages).toContain(
			"a page must be the only entry of the file's own 'root': remove root[1], root[2], \"r1\"",
		);
	});

	it("counts an object of a type it does not know among them", () => {
		expect(errorsOf(file([page([]), { id: "n1", type: "note" }]))).toEqual([
			{
				path: "root[0]",
				id: "body",
				message:
					"a page must be the only entry of the file's own 'root': remove \"n1\"",
			},
		]);
	});

	it("opens beside an entry of an unknown type without an id, which no file keeps", () => {
		const doc = file([page([]), { type: "futureShape" }]);

		expect(parse(doc)).toMatchObject({ kind: "ok", doc: file([page([])]) });
		expect(warningsOf(doc).map(({ path }) => path)).toEqual(["root[1].type"]);
	});

	it("names an entry by its place when its id is too long to repeat in every error", () => {
		const longId = "r".repeat(101);
		const longestNamedId = "s".repeat(100);

		expect(
			errorsOf(file([page([]), rect(longId), rect(longestNamedId)])),
		).toEqual([
			{
				path: "root[0]",
				id: "body",
				message: `a page must be the only entry of the file's own 'root': remove root[1], "${longestNamedId}"`,
			},
		]);
		expect(errorsOf(file([group(longId, [page([]), rect("r1")])]))).toEqual([
			{
				path: "root[0].children[0]",
				id: "body",
				message:
					"a page must be the only entry of the file's own 'root': take it out of the group holding it",
			},
		]);
	});

	it("keeps finding a page by its own id, however long that is", () => {
		const longId = "b".repeat(101);

		expect(
			errorsOf(file([page([], { id: longId }), rect("r1")])).map(
				({ id }) => id,
			),
		).toEqual([longId]);
	});

	it("gives each of two pages an error naming the other", () => {
		expect(
			errorsOf(file([page([]), page([], { id: "body-2" })])).map(
				({ path, message }) => [path, message.split(": ")[1]],
			),
		).toEqual([
			["root[0]", 'remove "body-2"'],
			["root[1]", 'remove "body"'],
		]);
	});

	it("marks the error as one the schema cannot spell out", () => {
		const result = parse(file([page([]), rect("r1")]));
		expect(result).toMatchObject({
			kind: "structure-error",
			diagnostics: [{ id: "body", beyondSchema: true }],
		});
	});

	it("refuses a page in a group, a canvas and a page, naming what it has to leave", () => {
		const rule = "a page must be the only entry of the file's own 'root'";

		expect(
			errorsOf(file([group("g1", [rect("r1"), rect("r2"), page([])])])),
		).toEqual([
			{
				path: "root[0].children[2]",
				id: "body",
				message: `${rule}: take it out of group "g1"`,
			},
		]);
		expect(errorsOf(file([nestedCanvas("c1", [page([])])]))).toEqual([
			{
				path: "root[0].doc.root[0]",
				id: "body",
				message: `${rule}: take it out of canvas "c1"`,
			},
		]);
		expect(errorsOf(file([page([page([], { id: "inner" })])]))).toEqual([
			{
				path: "root[0].children[0]",
				id: "inner",
				message: `${rule}: take it out of page "body"`,
			},
		]);
	});

	it("says which kind of object holds it where that has no id to be named by", () => {
		const messages = errorsOf(
			file([{ ...group("", [rect("r1"), rect("r2"), page([])]) }]),
		).map(({ message }) => message);

		expect(messages).toContain(
			"a page must be the only entry of the file's own 'root': take it out of the group holding it",
		);
	});
});

describe("parse: where a paragraph may sit", () => {
	it("refuses one at the top of a document, the file's own or a nested one", () => {
		const message =
			"a paragraph must sit directly in a page, not at the top of 'root'";

		expect(errorsOf(file([paragraph("p1")]))).toEqual([
			{ path: "root[0]", id: "p1", message },
		]);
		expect(errorsOf(file([nestedCanvas("c1", [paragraph("p1")])]))).toEqual([
			{ path: "root[0].doc.root[0]", id: "p1", message },
		]);
	});

	it("refuses one in a group, in a drawing and in a page alike", () => {
		const message =
			'a paragraph must sit directly in a page, not in group "g1"';
		const groupOfOne = group("g1", [paragraph("p1"), rect("r1"), rect("r2")]);

		expect(errorsOf(file([groupOfOne]))).toEqual([
			{ path: "root[0].children[0]", id: "p1", message },
		]);
		expect(errorsOf(file([page([groupOfOne])]))).toContainEqual({
			path: "root[0].children[0].children[0]",
			id: "p1",
			message,
		});
	});
});

describe("parse: what a page may hold", () => {
	it.each([
		["a shape", rect("x1"), "rect"],
		["a group", group("x1", [rect("r1"), rect("r2")]), "group"],
		["a canvas", nestedCanvas("x1", []), "canvas"],
		[
			"a connector",
			{
				id: "x1",
				type: "connector",
				points: [],
				source: { owner: { id: "p1" }, anchor: { kind: "center" } },
				target: { owner: { id: "p1" }, anchor: { kind: "center" } },
			},
			"connector",
		],
	])("refuses %s with one error", (_, object, type) => {
		expect(errorsOf(file([page([paragraph("p1"), object])]))).toEqual([
			{
				path: "root[0].children[1]",
				id: "x1",
				message: `a page holds paragraphs only: "${type}" cannot sit in one`,
			},
		]);
	});

	it("refuses a page without a list of children", () => {
		expect(errorsOf(file([{ id: "body", type: "page" }]))).toEqual([
			expect.objectContaining({ path: "root[0].children" }),
		]);
		expect(errorsOf(file([page("text")]))).toEqual([
			expect.objectContaining({ path: "root[0].children" }),
		]);
	});
});

describe("parse: the fields of a page and of a paragraph", () => {
	it("reads a kind it does not know as body text, dropping it with a warning", () => {
		const doc = file([
			page([paragraph("p1", { kind: "callout", text: "note" })]),
		]);

		expect(parse(doc)).toEqual({
			kind: "ok",
			doc: file([page([paragraph("p1", { text: "note" })])]),
			warnings: [
				{
					path: "root[0].children[0].kind",
					id: "p1",
					message:
						'Unknown kind value "callout": the field was ignored and will be dropped on save.',
					severity: "warning",
				},
			],
		});
	});

	it.each([
		["kind", 1],
		["listLevel", 9],
		["listLevel", -1],
		["listLevel", 1.5],
		["listLevel", "1"],
	])("refuses a paragraph whose `%s` is %s", (key, value) => {
		expect(errorsOf(file([page([paragraph("p1", { [key]: value })])]))).toEqual(
			[expect.objectContaining({ path: `root[0].children[0].${key}` })],
		);
	});

	it("refuses a page whose `headingNumbers` is no boolean", () => {
		expect(errorsOf(file([page([], { headingNumbers: "yes" })]))).toEqual([
			expect.objectContaining({ path: "root[0].headingNumbers" }),
		]);
	});

	it("drops the size and the family of a run with a warning each", () => {
		const doc = file([
			page([
				paragraph("p1", {
					text: [
						{
							text: "a",
							fontSize: 40,
							fontFamily: "serif",
							fontWeight: "bold",
						},
					],
				}),
			]),
		]);

		expect(parse(doc)).toMatchObject({
			kind: "ok",
			doc: file([
				page([paragraph("p1", { text: [{ text: "a", fontWeight: "bold" }] })]),
			]),
		});
		expect(warningsOf(doc).map(({ path }) => path)).toEqual([
			"root[0].children[0].text[0].fontSize",
			"root[0].children[0].text[0].fontFamily",
		]);
	});

	it("drops a position and a style written on a paragraph as unknown properties", () => {
		const doc = file([
			page([paragraph("p1", { x: 10, fontSize: 40, text: "a" })]),
		]);

		expect(parse(doc)).toMatchObject({
			kind: "ok",
			doc: file([page([paragraph("p1", { text: "a" })])]),
		});
		expect(warningsOf(doc).map(({ path }) => path)).toEqual([
			"root[0].children[0].x",
			"root[0].children[0].fontSize",
		]);
	});
});
