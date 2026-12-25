import type { EditorState, Transaction } from "prosemirror-state";

import { markOwnStep } from "../pageTransactions";

/** Puts the numbers of the headings on or takes them off, a step of its own. */
export const createHeadingNumbersTransaction = ({
	doc,
	tr: transaction,
}: EditorState): Transaction =>
	markOwnStep(
		transaction.setDocAttribute("headingNumbers", !doc.attrs.headingNumbers),
	);
