import type { Selection } from "prosemirror-state";
import { TextSelection } from "prosemirror-state";

/** Whether what is selected is text of one paragraph, or a caret: the browser's own to write over. */
export const isWithinParagraph = (selection: Selection): boolean =>
	selection instanceof TextSelection &&
	selection.$from.sameParent(selection.$to);
