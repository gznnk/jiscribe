import type {
	ObjectDoc,
	ParagraphDoc,
	RichText,
	TextRunStyle,
} from "@jiscribe/doc";
import {
	DEFAULT_PARAGRAPH_KIND,
	normalizeRichText,
	ParagraphFeatures,
	richTextToPlain,
} from "@jiscribe/doc";
import type { Mark, Node } from "prosemirror-model";

import type { PageMarkName } from "./pageSchema";
import { pageSchema } from "./pageSchema";

const markNames = Object.keys(pageSchema.marks) as PageMarkName[];

/** One mark for each field of the style that is set. */
const createRunMarks = (runStyle: TextRunStyle): Mark[] =>
	markNames.flatMap((markName) => {
		const value = runStyle[markName];
		return value === undefined
			? []
			: [pageSchema.marks[markName].create({ value })];
	});

/** The text and line breaks of a paragraph, a break marked as the run it is in is. */
const createInlineNodes = (text: RichText): Node[] => {
	const runs = typeof text === "string" ? [{ text }] : text;
	return runs.flatMap((run) => {
		const runMarks = createRunMarks(run);
		return run.text
			.split("\n")
			.flatMap((line, index) => [
				...(index === 0
					? []
					: [pageSchema.nodes.hardBreak.create(null, null, runMarks)]),
				...(line === "" ? [] : [pageSchema.text(line, runMarks)]),
			]);
	});
};

/**
 * Builds the node one block of a page is while it is on screen.
 *
 * @param block - The block as the document holds it. A field left out gives the same
 *   node as its default spelled out; an object that is no paragraph is kept whole in a
 *   node that shows its type
 */
export const convertBlockToNode = (block: ObjectDoc): Node => {
	if (block.type !== ParagraphFeatures.type) {
		return pageSchema.nodes.unknownBlock.create({ object: block });
	}
	const {
		id,
		meta = null,
		kind = DEFAULT_PARAGRAPH_KIND,
		listLevel = 0,
		text = "",
	} = block as ParagraphDoc;
	if (kind === "code") {
		const code = richTextToPlain(text);
		return pageSchema.nodes.codeBlock.create(
			{ id, meta },
			code === "" ? null : pageSchema.text(code),
		);
	}
	return pageSchema.nodes.paragraph.create(
		{ id, meta, kind, listLevel },
		createInlineNodes(text),
	);
};

/** The body a node of text holds, in canonical form (normalizeRichText). */
const readRichText = (block: Node): RichText =>
	normalizeRichText(
		block.children.map((inline) => ({
			text: inline.isText ? inline.text! : "\n",
			...Object.fromEntries(
				inline.marks.map(({ type, attrs }) => [type.name, attrs.value]),
			),
		})),
	);

/**
 * Builds the block a node of a page is in the document, the way back from
 * convertBlockToNode. A field at its default is left out.
 *
 * @param node - A block of the page; one of text has to have an id
 */
export const convertNodeToBlock = (node: Node): ObjectDoc => {
	if (node.type === pageSchema.nodes.unknownBlock) {
		return node.attrs.object as ObjectDoc;
	}
	const { id, meta, kind = "code", listLevel = 0 } = node.attrs;
	if (id === null) {
		throw new Error("a paragraph of the page has no id");
	}
	const text = readRichText(node);
	return {
		id,
		type: ParagraphFeatures.type,
		...(meta !== null && { meta }),
		...(kind !== DEFAULT_PARAGRAPH_KIND && { kind }),
		...(listLevel !== 0 && { listLevel }),
		...(text !== "" && { text }),
	} as ParagraphDoc;
};
