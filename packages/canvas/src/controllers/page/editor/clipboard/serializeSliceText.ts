import type { Slice } from "prosemirror-model";

import { pageSchema } from "../pageSchema";

/** The plain text of what is copied: a line for each paragraph, with the line breaks in it. */
export const serializeSliceText = ({ content }: Slice): string =>
	content.content
		.filter(({ type }) => type !== pageSchema.nodes.unknownBlock)
		.map((block) => block.textBetween(0, block.content.size))
		.join("\n");
