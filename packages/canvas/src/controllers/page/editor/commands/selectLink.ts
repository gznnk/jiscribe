import type { EditorState, Transaction } from "prosemirror-state";
import { TextSelection } from "prosemirror-state";

import { readLinkRangeAt } from "../../../style/walk/readLinkRangeAt";
import { pageSchema } from "../pageSchema";

/** Selects the whole of the link a caret is in or at an end of (readLinkRangeAt); null where there is none. */
export const createLinkSelectionTransaction = (
	state: EditorState,
): Transaction | null => {
	const { selection } = state;
	const { $from } = selection;
	if (!(selection instanceof TextSelection) || !selection.empty) {
		return null;
	}
	const linkRange = readLinkRangeAt(
		$from.parent.children.map((inline) => ({
			text: inline.text ?? "\n",
			link: pageSchema.marks.link.isInSet(inline.marks)?.attrs.value,
		})),
		$from.parentOffset,
	);
	return linkRange === null
		? null
		: state.tr.setSelection(
				TextSelection.create(
					state.doc,
					$from.start() + linkRange.start,
					$from.start() + linkRange.end,
				),
			);
};
