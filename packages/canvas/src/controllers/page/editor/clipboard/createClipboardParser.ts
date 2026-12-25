import type { ParseOptions } from "prosemirror-model";
import { DOMParser, Fragment, Slice } from "prosemirror-model";

import { readPastedBlocks } from "./readPastedBlocks";
import { pageSchema } from "../pageSchema";

class ClipboardParser extends DOMParser {
	constructor() {
		// The rules of the schema are for the page on screen, whose tags stand for other kinds.
		super(pageSchema, []);
	}

	parseSlice(container: Node, _options?: ParseOptions): Slice {
		return new Slice(Fragment.from(readPastedBlocks(container)), 0, 0);
	}
}

/** Makes what ProseMirror reads the HTML of a clipboard or a drop by (readPastedBlocks). */
export const createClipboardParser = (): DOMParser => new ClipboardParser();
