import type { EditorState } from "prosemirror-state";

import { readBlockId } from "./followSelection";

/**
 * Tells one selected text from another: the ids of the paragraphs at both ends and the
 * letters, wherever on the page they are. It holds every selected letter, so it is not one
 * to read on each change of the selection.
 */
export const readSelectionKey = ({
	doc,
	selection: { $from, $to, from, to },
}: EditorState): string =>
	JSON.stringify([
		...[$from, $to].map((end) =>
			end.depth === 0 ? null : readBlockId(end.parent),
		),
		doc.textBetween(from, to, "\n", "\n"),
	]);
