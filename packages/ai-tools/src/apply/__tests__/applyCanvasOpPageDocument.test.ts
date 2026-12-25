import {
	type CanvasDoc,
	createCanvasParser,
	createDocOps,
	readPage,
} from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	type AiDocOp,
	MAX_DESCRIBE_CHARS,
	MAX_SUMMARY_CHARS,
} from "../../canvasOps";
import { createCanvasToolSet } from "../../canvasToolSet";
import { applyCanvasOp } from "../applyCanvasOp";
import { createCanvasOpHistory } from "../canvasOpHistory";
import type { AiDocBridge } from "../docBridge";

const docOps = createDocOps();

const builtinToolSet = createCanvasToolSet(null, []);

/** The blocks of the page `body` most tests start from: one paragraph of each kind the sentences tell apart, and one block of a type no build knows */
const PAGE_BLOCKS: readonly Record<string, unknown>[] = [
	{ id: "heading", type: "paragraph", kind: "title", text: "Plan" },
	{ id: "intro", type: "paragraph", text: "First words" },
	{ id: "item", type: "paragraph", kind: "bullet", listLevel: 1, text: "Milk" },
	{ id: "hexagram-1", type: "hexagram", spikes: 6 },
];

/** Applies ops one after another on a page document holding `blocks` */
const createPageApplier = (
	blocks: readonly Record<string, unknown>[] = PAGE_BLOCKS,
) => {
	const parsed = createCanvasParser().parse(
		JSON.stringify({
			version: 1,
			root: [{ id: "body", type: "page", children: blocks }],
		}),
	);
	if (parsed.kind !== "ok") {
		throw new Error(`the page document does not parse: ${parsed.kind}`);
	}
	let doc: CanvasDoc = parsed.doc;
	const bridge: AiDocBridge = {
		getDoc: () => doc,
		replaceDoc: (nextDoc) => {
			doc = nextDoc;
		},
	};
	const history = createCanvasOpHistory();
	return {
		apply: (op: AiDocOp) =>
			applyCanvasOp(op, bridge, history, docOps, builtinToolSet),
		readDoc: () => doc,
		readBlockIds: () => readPage(doc)?.children.map(({ id }) => id),
	};
};

/** The sentence ahead of the JSON a summary list ends with */
const readLead = (text: string): string => text.slice(0, text.indexOf("\n"));

describe("reading a page document", () => {
	it("lists the page and its blocks in the order they are read, not drawn", () => {
		const { apply } = createPageApplier();

		const { text } = apply({ kind: "listObjects" });

		expect(readLead(text)).toBe(
			"5 object(s), the page first and then what it holds from top to bottom (1 of them flagged unknownType: a type this build does not know, kept in the file as written; deleting and reordering reach it, its text and properties are out of reach):",
		);
		expect(
			(JSON.parse(text.slice(text.indexOf("\n"))) as { id: string }[]).map(
				({ id }) => id,
			),
		).toEqual(["body", "heading", "intro", "item", "hexagram-1"]);
	});

	it("says how to reach the rest of a list too long, in the terms of a page", () => {
		const { apply } = createPageApplier(
			Array.from({ length: 80 }, (_, index) => ({
				id: `paragraph-${index}`,
				type: "paragraph",
				text: "word ".repeat(Math.ceil(MAX_SUMMARY_CHARS / 80 / 5)),
			})),
		);

		const { text } = apply({ kind: "listObjects" });

		expect(text).toMatch(/\(showing the first \d+ of 81 objects;/);
		expect(text).toContain(
			'Find a paragraph by its text with find_objects, or read the page whole with get_object on "body".)',
		);
	});

	it("calls it a document where describe_canvas cannot show it whole", () => {
		const { apply } = createPageApplier([
			{
				id: "long",
				type: "paragraph",
				text: "word ".repeat(MAX_DESCRIBE_CHARS),
			},
		]);

		expect(readLead(apply({ kind: "describeCanvas" }).text)).toContain(
			"read list_objects for the whole document as summaries",
		);
	});

	it("finds paragraphs from top to bottom", () => {
		const { apply } = createPageApplier();

		const { text } = apply({ kind: "findObjects", text: "i" });

		expect(readLead(text)).toBe("2 match(es), from top to bottom:");
	});

	it("says why nothing matches, a rect holding nothing on a page", () => {
		const { apply } = createPageApplier();

		expect(apply({ kind: "findObjects", text: "nowhere" }).text).toBe(
			"no object matches: the page document holds 5 object(s), the page included, and every condition you gave has to hold at once, so drop one of them or widen it",
		);
		expect(
			apply({
				kind: "findObjects",
				within: { x: -1e6, y: -1e6, width: 2e6, height: 2e6 },
			}).text,
		).toBe(
			"no object matches: a page document has no coordinates, so none of its paragraphs lies within a rect; search by text or type instead",
		);
	});

	it("answers that nothing on a page has a box", () => {
		const { apply } = createPageApplier();

		expect(apply({ kind: "getObjectBounds", id: "intro" })).toEqual({
			ok: true,
			text: '"intro" has no box to measure: a page document has no coordinates (get_z_order tells where a paragraph stands on the page)',
		});
		for (const ids of [undefined, ["intro", "item"]]) {
			expect(apply({ kind: "getCombinedBounds", ids })).toEqual({
				ok: true,
				text: "there is nothing to measure: a page document has no coordinates",
			});
		}
	});

	it.each([
		[
			"heading",
			'"heading" stands at index 0 of the 4 block(s) of the page, counting from the top; it is already the first, so reorder_objects "back" would change nothing',
		],
		[
			"intro",
			'"intro" stands at index 1 of the 4 block(s) of the page, counting from the top; reorder_objects "back" would make it the first, "front" the last',
		],
		[
			"hexagram-1",
			'"hexagram-1" stands at index 3 of the 4 block(s) of the page, counting from the top; it is already the last, so reorder_objects "front" would change nothing',
		],
		[
			"body",
			'"body" is the page itself, which stands in no order; ask about one of its paragraphs instead',
		],
	])("tells where %s stands on the page", (id, text) => {
		const { apply } = createPageApplier();

		expect(apply({ kind: "getZOrder", id })).toEqual({ ok: true, text });
	});

	it("tells that the only paragraph of a page cannot be reordered", () => {
		const { apply } = createPageApplier([{ id: "lone", type: "paragraph" }]);

		expect(apply({ kind: "getZOrder", id: "lone" }).text).toBe(
			'"lone" stands at index 0 of the 1 block(s) of the page, counting from the top; it is the only one, so reorder_objects would change nothing',
		);
	});

	it("answers that a paragraph sits in no group and is joined to nothing", () => {
		const { apply } = createPageApplier();

		expect(apply({ kind: "getParentGroup", id: "intro" }).text).toBe(
			'"intro" sits in no group: the page holds it directly',
		);
		expect(apply({ kind: "getParentGroup", id: "body" }).text).toBe(
			'"body" sits in no group: it is the page itself',
		);
		expect(apply({ kind: "getConnectors", id: "intro" }).text).toBe(
			'no connector has an end on "intro": a page document has no connectors',
		);
		expect(apply({ kind: "getConnectedObjects", id: "intro" }).text).toBe(
			'"intro" reaches no other object: a page document has no connectors',
		);
	});

	it.each<AiDocOp>([
		{ kind: "getObjectBounds", id: "gone" },
		{ kind: "getCombinedBounds", ids: ["gone"] },
		{ kind: "getZOrder", id: "gone" },
		{ kind: "getParentGroup", id: "gone" },
		{ kind: "getConnectors", id: "gone" },
		{ kind: "getConnectedObjects", id: "gone" },
	])("still refuses an id the page does not hold: $kind", (op) => {
		const { apply } = createPageApplier();

		expect(apply(op)).toEqual({
			ok: false,
			text: expect.stringContaining("gone") as string,
		});
	});
});

describe("changing a page document", () => {
	it.each([
		["front", "to the end of the page", ["heading", "item", "hexagram-1"], 3],
		["back", "to the top of the page", ["heading", "item", "hexagram-1"], 0],
		[
			"forward",
			"one place down the page",
			["heading", "item", "hexagram-1"],
			2,
		],
		["backward", "one place up the page", ["heading", "item", "hexagram-1"], 0],
	] as const)(
		"says where %s puts a paragraph",
		(placement, phrase, otherIds, index) => {
			const { apply, readBlockIds } = createPageApplier();

			const { text } = apply({
				kind: "reorderObjects",
				ids: ["intro"],
				placement,
			});

			expect(text).toBe(`moved "intro" ${phrase}`);
			const expectedIds: string[] = [...otherIds];
			expectedIds.splice(index, 0, "intro");
			expect(readBlockIds()).toEqual(expectedIds);
		},
	);

	it("names the paragraphs moved together in the order they end up in", () => {
		const { apply, readBlockIds } = createPageApplier();

		const { text } = apply({
			kind: "reorderObjects",
			ids: ["item", "heading"],
			placement: "front",
		});

		expect(text).toBe('moved "heading", "item" to the end of the page');
		expect(readBlockIds()).toEqual(["intro", "hexagram-1", "heading", "item"]);
	});

	it.each([
		["front", ["hexagram-1", "item"], "ends", '"item", "hexagram-1"'],
		["forward", ["hexagram-1"], "ends", '"hexagram-1"'],
		["back", ["heading"], "starts", '"heading"'],
		["backward", ["heading", "intro"], "starts", '"heading", "intro"'],
	] as const)(
		"says that nothing moved when %s leaves the order as it is",
		(placement, ids, pageEnd, named) => {
			const { apply } = createPageApplier();

			expect(
				apply({ kind: "reorderObjects", ids: [...ids], placement }).text,
			).toBe(`nothing moved: the page already ${pageEnd} with ${named}`);
		},
	);

	it("says that the page itself stands in no order", () => {
		const { apply } = createPageApplier();

		expect(
			apply({ kind: "reorderObjects", ids: ["body"], placement: "front" }).text,
		).toBe(
			'nothing moved: "body" is the page itself, which stands in no order; name its paragraphs instead',
		);
	});

	it("answers a style with what decides the look of a paragraph", () => {
		const { apply, readDoc } = createPageApplier();
		const docBefore = structuredClone(readDoc());

		const { ok, text } = apply({
			kind: "setStyle",
			ids: ["intro", "body"],
			style: { fill: "#fff3cd" },
		});

		expect(ok).toBe(true);
		expect(text).toBe(
			"nothing styled: a paragraph takes its look from its kind, which set_extra_props changes; set_text_styles styles part of its text, and set_background colors the paper",
		);
		expect(readDoc()).toEqual(docBefore);
	});

	it("speaks of the paper when it is the background that changes", () => {
		const { apply, readDoc } = createPageApplier();

		expect(apply({ kind: "setBackground", color: "#fdf6e3" }).text).toBe(
			"painted the paper #fdf6e3",
		);
		expect(readDoc().background).toBe("#fdf6e3");
		expect(apply({ kind: "setBackground", color: null }).text).toBe(
			"cleared the color of the paper, so it follows the viewer's theme again",
		);
	});

	it.each([
		["a kind", { kind: "body" }, "set kind"],
		["a kind and a level", { kind: "quote", listLevel: 3 }, "set kind"],
	])("says that listLevel went with %s that is no list", (_, props, lead) => {
		const { apply, readDoc } = createPageApplier();

		const { text } = apply({
			kind: "setExtraProps",
			id: "item",
			extraProps: props,
		});

		expect(text).toBe(
			`${lead} on "item"; listLevel went with that: only a paragraph of kind "bullet" or "numbered" has one`,
		);
		expect(docOps.getObject(readDoc(), "item")).not.toHaveProperty("listLevel");
	});

	it("says that nothing shows a listLevel on a paragraph that is no list item", () => {
		const { apply } = createPageApplier();

		expect(
			apply({
				kind: "setExtraProps",
				id: "intro",
				extraProps: { listLevel: 2 },
			}).text,
		).toBe(
			'set listLevel on "intro"; listLevel shows only once its kind is "bullet" or "numbered"',
		);
	});

	it.each([
		["item", { kind: "numbered" }, 'set kind on "item"'],
		["item", { listLevel: 3 }, 'set listLevel on "item"'],
		["intro", { kind: "heading1" }, 'set kind on "intro"'],
		["body", { headingNumbers: true }, 'set headingNumbers on "body"'],
	])(
		"adds nothing about listLevel to a write on %s of %o",
		(id, props, text) => {
			const { apply } = createPageApplier();

			expect(apply({ kind: "setExtraProps", id, extraProps: props }).text).toBe(
				text,
			);
		},
	);
});

describe("what a page document refuses", () => {
	it("names the tool that was called, not the op behind it", () => {
		const { apply, readDoc } = createPageApplier();
		const docBefore = readDoc();

		expect(
			apply({ kind: "setPositions", entries: [{ id: "intro", x: 10 }] }),
		).toEqual({
			ok: false,
			text: "a page document has no coordinates: set_positions works on a canvas only",
		});
		expect(readDoc()).toBe(docBefore);
	});

	it("does not speak of an outer canvas when a shape is to go beside a paragraph", () => {
		const { apply } = createPageApplier();
		const objects = [{ type: "rect", x: 0, y: 0 }];

		expect(
			apply({
				kind: "addObjects",
				objects,
				parentGroupId: "intro",
				parentCanvasId: "body",
			}).text,
		).toBe('body is "page", not a canvas');
		expect(
			apply({ kind: "addObjects", objects, parentGroupId: "intro" }).text,
		).toBe(
			"a page document has no coordinates: add_objects works on a canvas only",
		);
	});
});

describe("undoing on a page document", () => {
	it("says that the document changed when someone else's edit is in the way", () => {
		const { apply, readDoc } = createPageApplier();
		apply({ kind: "setTexts", entries: [{ id: "intro", text: "Mine" }] });
		docOps.setText(readDoc(), "item", "Theirs");

		expect(apply({ kind: "undo" })).toEqual({
			ok: false,
			text: "the document changed after your last edit, so undoing it would discard someone else's work; read it again and fix it forward instead",
		});
	});
});
