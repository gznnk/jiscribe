import type { ParagraphKind } from "@jiscribe/doc";
import type { Node } from "prosemirror-model";

import { pageSchema } from "./pageSchema";

/** The kind of paragraph a block is, code included; null for one of a type the page does not know. */
export const readBlockKind = ({ type, attrs }: Node): ParagraphKind | null => {
	switch (type) {
		case pageSchema.nodes.unknownBlock:
			return null;
		case pageSchema.nodes.codeBlock:
			return "code";
		default:
			return attrs.kind;
	}
};
