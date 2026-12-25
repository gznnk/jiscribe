import { createCanvasParser } from "@jiscribe/doc";
import type { EditorState } from "prosemirror-state";
import { expect } from "vitest";

import { convertPageNodeToFile } from "../../convertPageNodeToFile";
import { createPageNode } from "../../createPageNode";

/**
 * Expects the page, written to a file and read back by the parser, to be the one in the
 * state. One that is not counts as changed by someone else once a host hands it back.
 */
export const expectReadBack = ({ doc }: EditorState): void => {
	const text = JSON.stringify(convertPageNodeToFile(doc));
	const result = createCanvasParser().parse(text);
	if (result.kind !== "ok") {
		throw new Error(`the parser refuses the page: ${text}`);
	}
	expect(createPageNode(result.doc).toJSON()).toEqual(doc.toJSON());
	expect(createPageNode(result.doc).eq(doc)).toBe(true);
};
