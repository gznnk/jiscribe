import { describe, expect, it } from "vitest";

import {
	docOps,
	parseDoc,
	readObject,
	unknownObjectFields,
} from "./support/docFixtures";
import { resolveDocDefinitions } from "../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { DocOps } from "../createDocOps";
import {
	CanvasOnlyOperationError,
	describeCanvasOnlyRefusal,
	DocOperationError,
} from "../errors";
import type { ObjectFilter } from "../query";
import { routeConnectors } from "../routing";

/**
 * A page document as a host loads it: a title, a paragraph styled in parts, a list item a
 * level deep, a block of code, and last a block of a type no definition supplies.
 */
const pageDocument = (): CanvasDoc =>
	parseDoc({
		version: 1,
		root: [
			{
				id: "page",
				type: "page",
				children: [
					{ id: "title", type: "paragraph", kind: "title", text: "Plan" },
					{
						id: "intro",
						type: "paragraph",
						text: [{ text: "First " }, { text: "words", fontWeight: "bold" }],
					},
					{
						id: "item",
						type: "paragraph",
						kind: "bullet",
						listLevel: 2,
						text: "An item",
					},
					{
						id: "code",
						type: "paragraph",
						kind: "code",
						text: "const answer = 42;",
					},
					unknownObjectFields("hexagram-1"),
				],
			} as ObjectDoc,
		],
	});

/** The ids of the page's blocks, top to bottom. */
const blockIds = (doc: CanvasDoc): string[] =>
	(readObject(doc, "page").children as ObjectDoc[]).map(({ id }) => id);

/** What `edit` is refused with, failing the test when it is not refused. */
const readRefusal = (edit: () => unknown): string => {
	try {
		edit();
	} catch (error) {
		expect(error).toBeInstanceOf(DocOperationError);
		return (error as DocOperationError).message;
	}
	return expect.unreachable("the edit was not refused");
};

/** Expect `edit` to be refused with exactly `message` and leave `doc` as it was. */
const expectRefusedUntouched = (
	doc: CanvasDoc,
	edit: () => unknown,
	message: string,
): void => {
	const before = structuredClone(doc);
	expect(readRefusal(edit)).toBe(message);
	expect(doc).toEqual(before);
};

/**
 * What an op does with a page document: answers or edits it, answers that there is none of
 * what it asks for, or refuses it for having no coordinates.
 */
type PageBehaviour = "usable" | "empty" | "refused";

/**
 * Every op with what it does on {@link pageDocument}, and a call that would have something
 * to do there if any would.
 */
const pageBehaviourByOp: Record<
	keyof DocOps,
	{ behaviour: PageBehaviour; call: (doc: CanvasDoc) => unknown }
> = {
	getObject: {
		behaviour: "usable",
		call: (doc) => docOps.getObject(doc, "intro"),
	},
	listObjects: {
		behaviour: "usable",
		call: (doc) => docOps.listObjects(doc),
	},
	findObjects: {
		behaviour: "usable",
		call: (doc) => docOps.findObjects(doc, { text: "item" }),
	},
	listTypes: { behaviour: "usable", call: () => docOps.listTypes() },
	getText: {
		behaviour: "usable",
		call: (doc) => docOps.getText(doc, "intro"),
	},
	setText: {
		behaviour: "usable",
		call: (doc) => docOps.setText(doc, "title", "Report"),
	},
	setTexts: {
		behaviour: "usable",
		call: (doc) => docOps.setTexts(doc, [{ id: "title", text: "Report" }]),
	},
	setInlineTextStyle: {
		behaviour: "usable",
		call: (doc) =>
			docOps.setInlineTextStyle(doc, "item", {
				match: "item",
				fontStyle: "italic",
			}),
	},
	setInlineTextStyles: {
		behaviour: "usable",
		call: (doc) =>
			docOps.setInlineTextStyles(doc, [
				{ id: "item", match: "item", link: "https://example.com/" },
			]),
	},
	deleteObjects: {
		behaviour: "usable",
		call: (doc) => docOps.deleteObjects(doc, ["intro", "hexagram-1"]),
	},
	reorderObjects: {
		behaviour: "usable",
		call: (doc) => docOps.reorderObjects(doc, ["intro"], "back"),
	},
	getZOrder: {
		behaviour: "usable",
		call: (doc) => docOps.getZOrder(doc, "intro"),
	},
	replaceObject: {
		behaviour: "usable",
		call: (doc) =>
			docOps.replaceObject(doc, "intro", {
				id: "intro",
				type: "paragraph",
				kind: "quote",
				text: "Rewritten",
			} as ObjectDoc),
	},
	setMeta: {
		behaviour: "usable",
		call: (doc) => docOps.setMeta(doc, { id: "intro", name: "Opening" }),
	},
	setExtraProps: {
		behaviour: "usable",
		call: (doc) => docOps.setExtraProps(doc, "intro", { kind: "heading1" }),
	},
	setBackground: {
		behaviour: "usable",
		call: (doc) => docOps.setBackground(doc, "#fafafa"),
	},
	getObjectBounds: {
		behaviour: "empty",
		call: (doc) => docOps.getObjectBounds(doc, "intro"),
	},
	getCombinedBounds: {
		behaviour: "empty",
		call: (doc) => docOps.getCombinedBounds(doc),
	},
	getConnectors: {
		behaviour: "empty",
		call: (doc) => docOps.getConnectors(doc, "intro"),
	},
	getConnectedObjects: {
		behaviour: "empty",
		call: (doc) => docOps.getConnectedObjects(doc, "intro"),
	},
	getParentGroup: {
		behaviour: "empty",
		call: (doc) => docOps.getParentGroup(doc, "intro"),
	},
	setStyle: {
		behaviour: "empty",
		call: (doc) =>
			docOps.setStyle(doc, ["intro", "page"], { fill: "#ff0000", fontSize: 9 }),
	},
	addObject: {
		behaviour: "refused",
		call: (doc) => docOps.addObject(doc, "rect", { x: 0, y: 0 }),
	},
	addObjects: {
		behaviour: "refused",
		call: (doc) => docOps.addObjects(doc, [{ type: "rect", x: 0, y: 0 }]),
	},
	connect: {
		behaviour: "refused",
		call: (doc) => docOps.connect(doc, { sourceId: "title", targetId: "item" }),
	},
	connectMany: {
		behaviour: "refused",
		call: (doc) =>
			docOps.connectMany(doc, [{ sourceId: "title", targetId: "item" }]),
	},
	updateConnector: {
		behaviour: "refused",
		call: (doc) => docOps.updateConnector(doc, "intro", { endArrow: "None" }),
	},
	updateConnectors: {
		behaviour: "refused",
		call: (doc) =>
			docOps.updateConnectors(doc, [{ id: "intro", endArrow: "None" }]),
	},
	remapConnectPoints: {
		behaviour: "refused",
		call: (doc) => docOps.remapConnectPoints(doc, "intro", {}),
	},
	setPosition: {
		behaviour: "refused",
		call: (doc) => docOps.setPosition(doc, "intro", { x: 0, y: 0 }),
	},
	setPositions: {
		behaviour: "refused",
		call: (doc) => docOps.setPositions(doc, [{ id: "intro", x: 0, y: 0 }]),
	},
	translateObjects: {
		behaviour: "refused",
		call: (doc) => docOps.translateObjects(doc, ["intro"], 10, 10),
	},
	resizeObject: {
		behaviour: "refused",
		call: (doc) => docOps.resizeObject(doc, "intro", { width: 100 }),
	},
	resizeObjects: {
		behaviour: "refused",
		call: (doc) => docOps.resizeObjects(doc, [{ id: "intro", width: 100 }]),
	},
	setHeightMode: {
		behaviour: "refused",
		call: (doc) => docOps.setHeightMode(doc, ["intro"], { mode: "auto" }),
	},
	setRotation: {
		behaviour: "refused",
		call: (doc) => docOps.setRotation(doc, ["intro"], 45),
	},
	setPoints: {
		behaviour: "refused",
		call: (doc) =>
			docOps.setPoints(doc, "intro", [
				{ x: 0, y: 0 },
				{ x: 1, y: 1 },
			]),
	},
	setPointsMany: {
		behaviour: "refused",
		call: (doc) =>
			docOps.setPointsMany(doc, [
				{
					id: "intro",
					points: [
						{ x: 0, y: 0 },
						{ x: 1, y: 1 },
					],
				},
			]),
	},
	alignObjects: {
		behaviour: "refused",
		call: (doc) => docOps.alignObjects(doc, ["title", "intro"], "left"),
	},
	distributeObjects: {
		behaviour: "refused",
		call: (doc) =>
			docOps.distributeObjects(doc, ["title", "intro", "item"], "vertical"),
	},
	layoutObjects: {
		behaviour: "refused",
		call: (doc) => docOps.layoutObjects(doc, undefined),
	},
	routeConnectors: {
		behaviour: "refused",
		call: (doc) => docOps.routeConnectors(doc, undefined),
	},
	groupObjects: {
		behaviour: "refused",
		call: (doc) => docOps.groupObjects(doc, ["title", "intro"]),
	},
	dissolveGroup: {
		behaviour: "refused",
		call: (doc) => docOps.dissolveGroup(doc, "page"),
	},
	dissolveGroups: {
		behaviour: "refused",
		call: (doc) => docOps.dissolveGroups(doc, ["page"]),
	},
	addObjectsToGroup: {
		behaviour: "refused",
		call: (doc) => docOps.addObjectsToGroup(doc, "page", ["intro"]),
	},
	removeObjectsFromGroup: {
		behaviour: "refused",
		call: (doc) => docOps.removeObjectsFromGroup(doc, ["intro"]),
	},
	getGroupMembers: {
		behaviour: "refused",
		call: (doc) => docOps.getGroupMembers(doc, "page"),
	},
	setView: {
		behaviour: "refused",
		call: (doc) => docOps.setView(doc, { open: "fit-all" }),
	},
};

/**
 * Expect the parser to read `doc` back just as it stands: `expectValid` alone would let
 * through what the parser takes the file with but drops (a size on a paragraph's run).
 */
const expectKeptByParser = (doc: CanvasDoc): void => {
	expect(parseDoc(doc)).toEqual(doc);
};

/** Whether an op answered that there is none of what it was asked for. */
const isEmptyAnswer = (answer: unknown): boolean =>
	answer === null ||
	answer === undefined ||
	(Array.isArray(answer) && answer.length === 0) ||
	(typeof answer === "object" &&
		"styledIds" in answer &&
		isEmptyAnswer(answer.styledIds));

/** What one op does on a page document, found by calling it. */
const observePageBehaviour = (
	operationName: keyof DocOps,
	call: (doc: CanvasDoc) => unknown,
): PageBehaviour => {
	const doc = pageDocument();
	const before = structuredClone(doc);
	let answer: unknown;
	try {
		answer = call(doc);
	} catch (error) {
		expect(error).toBeInstanceOf(CanvasOnlyOperationError);
		expect((error as Error).message).toBe(
			describeCanvasOnlyRefusal(operationName),
		);
		expect(doc).toEqual(before);
		return "refused";
	}
	expectKeptByParser(doc);
	const hasEdited = JSON.stringify(doc) !== JSON.stringify(before);
	return hasEdited || !isEmptyAnswer(answer) ? "usable" : "empty";
};

describe("every op on a page document", () => {
	it.each(Object.keys(docOps) as (keyof DocOps)[])(
		"%s does what the table says",
		(operationName) => {
			const entry = pageBehaviourByOp[operationName];
			expect(entry, `${operationName} is not in the table`).toBeDefined();

			expect(observePageBehaviour(operationName, entry.call)).toBe(
				entry.behaviour,
			);
		},
	);

	it("is refused in one sentence naming the op", () => {
		const doc = pageDocument();

		expectRefusedUntouched(
			doc,
			() => docOps.setPosition(doc, "intro", { x: 0, y: 0 }),
			"a page document has no coordinates: setPosition works on a canvas only",
		);
	});

	it("is refused by routeConnectors called on its own too", () => {
		expect(() =>
			routeConnectors(
				pageDocument(),
				undefined,
				resolveDocDefinitions(undefined),
			),
		).toThrow(CanvasOnlyOperationError);
	});
});

describe("reading a page document", () => {
	it("lists the page and, under it, its blocks from top to bottom", () => {
		const doc = pageDocument();

		expect(docOps.listObjects(doc)).toEqual([
			{ id: "page", type: "page", bounds: null, parentId: null, text: null },
			{
				id: "title",
				type: "paragraph",
				bounds: null,
				parentId: "page",
				text: "Plan",
			},
			{
				id: "intro",
				type: "paragraph",
				bounds: null,
				parentId: "page",
				text: "First words",
			},
			{
				id: "item",
				type: "paragraph",
				bounds: null,
				parentId: "page",
				text: "An item",
			},
			{
				id: "code",
				type: "paragraph",
				bounds: null,
				parentId: "page",
				text: "const answer = 42;",
			},
			{
				id: "hexagram-1",
				type: "hexagram",
				// Read from the fields it happens to state, as in any document
				bounds: { x: 500, y: 40, width: 80, height: 60 },
				parentId: "page",
				text: null,
				unknownType: true,
			},
		]);
	});

	it("finds a paragraph by its text or its type, and none inside a rect", () => {
		const doc = pageDocument();
		const findIds = (filter: ObjectFilter): string[] =>
			docOps.findObjects(doc, filter).map(({ id }) => id);

		expect(findIds({ text: "words" })).toEqual(["intro"]);
		expect(findIds({ type: "paragraph" })).toEqual([
			"title",
			"intro",
			"item",
			"code",
		]);
		expect(
			findIds({
				type: "paragraph",
				within: { x: -1e6, y: -1e6, width: 2e6, height: 2e6 },
			}),
		).toEqual([]);
	});

	it.each(["intro", "page"])("answers no box and no group for %s", (id) => {
		const doc = pageDocument();

		expect(docOps.getObjectBounds(doc, id)).toBeNull();
		expect(docOps.getCombinedBounds(doc, [id])).toBeNull();
		expect(docOps.getParentGroup(doc, id)).toBeNull();
	});
});

describe("the meta of a page document", () => {
	it("is written on the document, the page and a paragraph alike", () => {
		const doc = pageDocument();

		docOps.setMeta(doc, { name: "Plan of the year" });
		docOps.setMeta(doc, { id: "page", description: "All of it" });
		docOps.setMeta(doc, { id: "intro", name: "Opening" });

		expect(doc.meta).toEqual({ name: "Plan of the year" });
		expect(readObject(doc, "page").meta).toEqual({ description: "All of it" });
		expect(readObject(doc, "intro").meta).toEqual({ name: "Opening" });
		expectKeptByParser(doc);
	});
});

describe("naming a canvas of a page document", () => {
	it("is refused for the name first, a page document holding no canvas", () => {
		const doc = pageDocument();

		expectRefusedUntouched(
			doc,
			() => docOps.addObject(doc, "rect", { x: 0, y: 0 }, "page"),
			'page is "page", not a canvas',
		);
		expectRefusedUntouched(
			doc,
			() => docOps.setBackground(doc, "#fafafa", "missing"),
			"canvas not found: missing",
		);
	});
});

describe("deleteObjects on a page document", () => {
	it("refuses the page, deleting nothing of what was named with it", () => {
		const doc = pageDocument();
		const message =
			"the page cannot be deleted: it is the document itself; delete its paragraphs instead";

		expectRefusedUntouched(
			doc,
			() => docOps.deleteObjects(doc, ["page"]),
			message,
		);
		expectRefusedUntouched(
			doc,
			() => docOps.deleteObjects(doc, ["intro", "page", "item"]),
			message,
		);
	});

	it("leaves a page with no paragraph when every one is deleted", () => {
		const doc = pageDocument();

		docOps.deleteObjects(doc, blockIds(doc));

		expect(doc.root).toEqual([{ id: "page", type: "page", children: [] }]);
		expectKeptByParser(doc);
	});
});

describe("the text of a paragraph", () => {
	it("is rewritten with the styling of the characters kept", () => {
		const doc = pageDocument();

		docOps.setText(doc, "intro", "First two words");

		expect(readObject(doc, "intro").text).toEqual([
			{ text: "First two " },
			{ text: "words", fontWeight: "bold" },
		]);
	});

	it("loses the styling it does not show when a paragraph of code is rewritten", () => {
		const doc = pageDocument();
		docOps.setExtraProps(doc, "intro", { kind: "code" });

		docOps.setTexts(doc, [{ id: "intro", text: "First two words" }]);

		expect(readObject(doc, "intro").text).toBe("First two words");
	});

	it("takes a mark and an emphasis on a stretch of it", () => {
		const doc = pageDocument();

		docOps.setInlineTextStyles(doc, [
			{ id: "item", match: "An", fontWeight: "bold" },
			{ id: "item", match: "item", code: true },
		]);

		expect(readObject(doc, "item").text).toEqual([
			{ text: "An", fontWeight: "bold" },
			{ text: " " },
			{ text: "item", code: true },
		]);
		expectKeptByParser(doc);
	});

	it("takes no font or size on a stretch, the kind deciding both", () => {
		const doc = pageDocument();

		expectRefusedUntouched(
			doc,
			() =>
				docOps.setInlineTextStyle(doc, "item", {
					match: "item",
					fontSize: 20,
					fontFamily: "serif",
					fontWeight: "bold",
				}),
			"item is a paragraph, whose kind decides its fontSize and fontFamily, so no part of it takes another: change the kind with setExtraProps instead",
		);
		expectRefusedUntouched(
			doc,
			() =>
				docOps.setInlineTextStyles(doc, [
					{ id: "intro", match: "First", fontStyle: "italic" },
					{ id: "item", match: "item", fontSize: 20 },
				]),
			"entries[1] (item): item is a paragraph, whose kind decides its fontSize, so no part of it takes another: change the kind with setExtraProps instead — the document was left unchanged",
		);
	});

	it("takes no styling at all on a paragraph of code", () => {
		const doc = pageDocument();

		expectRefusedUntouched(
			doc,
			() =>
				docOps.setInlineTextStyle(doc, "code", {
					match: "answer",
					highlight: "yellow",
				}),
			'code is a paragraph of kind "code", which shows its text plain, so no part of it can be styled: give it another kind with setExtraProps first',
		);
	});
});

describe("the properties of a page and its paragraphs", () => {
	it("are the kind and the list level of a paragraph, and the numbering of a page", () => {
		const doc = pageDocument();

		expect(
			docOps.setExtraProps(doc, "intro", { kind: "numbered", listLevel: 1 }),
		).toEqual(["kind", "listLevel"]);
		expect(docOps.setExtraProps(doc, "page", { headingNumbers: true })).toEqual(
			["headingNumbers"],
		);

		expect(readObject(doc, "intro")).toMatchObject({
			kind: "numbered",
			listLevel: 1,
		});
		expect(readObject(doc, "page").headingNumbers).toBe(true);
		expectKeptByParser(doc);
	});

	it.each([
		[
			"intro",
			{ kind: "heading4" },
			"intro.kind must be one of: title, heading1, heading2, heading3, body, bullet, numbered, quote, code",
		],
		[
			"item",
			{ listLevel: 9 },
			"item.listLevel must be an integer between 0 and 8",
		],
		[
			"page",
			{ headingNumbers: "yes" },
			"page.headingNumbers must be a boolean",
		],
	])("are held to what the parser takes: %s %o", (id, extraProps, problem) => {
		const doc = pageDocument();

		expectRefusedUntouched(
			doc,
			() => docOps.setExtraProps(doc, id, extraProps),
			`cannot set extra props on "${id}": ${problem}`,
		);
	});

	it("do not reach the blocks of a page", () => {
		const doc = pageDocument();

		expectRefusedUntouched(
			doc,
			() => docOps.setExtraProps(doc, "page", { children: [] }),
			`extraProps on "page" must not carry "children": this type's own properties are "headingNumbers"`,
		);
	});

	it("lose the list level with a kind that is no list item", () => {
		const doc = pageDocument();

		expect(docOps.setExtraProps(doc, "item", { kind: "quote" })).toEqual([
			"kind",
		]);
		expect(readObject(doc, "item")).not.toHaveProperty("listLevel");

		expect(
			docOps.setExtraProps(doc, "intro", { kind: "body", listLevel: 3 }),
		).toEqual(["kind"]);
		expect(readObject(doc, "intro")).not.toHaveProperty("listLevel");
	});

	it("keep the list level from one kind of list item to the other", () => {
		const doc = pageDocument();

		docOps.setExtraProps(doc, "item", { kind: "numbered" });

		expect(readObject(doc, "item")).toMatchObject({
			kind: "numbered",
			listLevel: 2,
		});
	});
});

describe("the order of a page", () => {
	it("runs from back at the top to front at the end", () => {
		const doc = pageDocument();

		docOps.reorderObjects(doc, ["item"], "back");
		expect(blockIds(doc)).toEqual([
			"item",
			"title",
			"intro",
			"code",
			"hexagram-1",
		]);
		expect(docOps.getZOrder(doc, "item")).toEqual({ index: 0, total: 5 });

		docOps.reorderObjects(doc, ["title"], "front");
		expect(blockIds(doc)).toEqual([
			"item",
			"intro",
			"code",
			"hexagram-1",
			"title",
		]);

		docOps.reorderObjects(doc, ["intro"], "forward");
		expect(blockIds(doc)).toEqual([
			"item",
			"code",
			"intro",
			"hexagram-1",
			"title",
		]);
		expectKeptByParser(doc);
	});
});

describe("replaceObject on a page document", () => {
	it("refuses the page, whose paragraphs are edited by their own ids", () => {
		const doc = pageDocument();

		expectRefusedUntouched(
			doc,
			() =>
				docOps.replaceObject(doc, "page", {
					id: "page",
					type: "page",
					children: [],
				} as ObjectDoc),
			'cannot replace page "page" wholesale: its children carry ids of their own, so edit them through the ops by those ids',
		);
	});
});
