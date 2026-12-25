import {
	DEFAULT_PARAGRAPH_KIND,
	isListParagraphKind,
	isParagraphKind,
} from "@jiscribe/doc";
import type { Mark, Node } from "prosemirror-model";
import { Fragment, Slice } from "prosemirror-model";

import { convertBlockContent } from "../convertBlockContent";
import { isPageMarkValue } from "../isPageMarkValue";
import type { PageMarkName } from "../PageMarkName";
import { pageSchema } from "../pageSchema";
import { toListLevel } from "../toListLevel";

const { paragraph, codeBlock, unknownBlock } = pageSchema.nodes;

/** An id the parser takes, whether or not the page has it already; null for any other value. */
const readPastedId = (id: unknown): string | null =>
	typeof id === "string" && id !== "" && !(id in Object.prototype) ? id : null;

/**
 * What everything brought in from outside passes on its way into a page, however it was
 * put together: any program may claim to be a page, and the parser refuses a whole file
 * for one value it does not take. Every block is made anew from its text and the values
 * that pass; one that does not is dropped and its text stays. `meta` and blocks of an
 * unknown type cannot be checked and are left out.
 *
 * @param slice - What came in, its paragraphs in whatever wraps them
 * @param isColor - `isCssColor`, which only a browser can answer
 * @returns A row of paragraphs and blocks of code, closed at both ends
 */
export const cleanPastedSlice = (
	{ content }: Slice,
	isColor: (value: unknown) => boolean,
): Slice => {
	const isMarkTaken = ({ type, attrs }: Mark): boolean =>
		isPageMarkValue(type.name as PageMarkName, attrs.value, isColor);

	const cleanParagraph = (block: Node): Node => {
		const { id, kind, listLevel } = block.attrs;
		const cleanKind =
			isParagraphKind(kind) && kind !== "code" ? kind : DEFAULT_PARAGRAPH_KIND;
		return paragraph.create(
			{
				id: readPastedId(id),
				kind: cleanKind,
				listLevel: isListParagraphKind(cleanKind) ? toListLevel(listLevel) : 0,
			},
			convertBlockContent(block, paragraph).map((inline) =>
				inline.mark(inline.marks.filter(isMarkTaken)),
			),
		);
	};

	const cleanBlocks: Node[] = [];
	let looseText: Node[] = [];
	const closeLooseText = (): void => {
		if (looseText.length > 0) {
			cleanBlocks.push(cleanParagraph(paragraph.create(null, looseText)));
			looseText = [];
		}
	};
	const cleanContent = (nodes: Fragment): void => {
		nodes.forEach((node) => {
			if (node.isInline) {
				looseText.push(node);
				return;
			}
			closeLooseText();
			if (node.type === paragraph) {
				cleanBlocks.push(cleanParagraph(node));
			} else if (node.type === codeBlock) {
				cleanBlocks.push(
					codeBlock.create(
						{ id: readPastedId(node.attrs.id) },
						convertBlockContent(node, codeBlock),
					),
				);
			} else if (node.type !== unknownBlock) {
				cleanContent(node.content);
			}
		});
		closeLooseText();
	};
	cleanContent(content);
	return new Slice(Fragment.from(cleanBlocks), 0, 0);
};
