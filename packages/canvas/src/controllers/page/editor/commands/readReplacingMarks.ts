import type { Mark } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";

/** The marks text put in the place of the selection gets: those of what it replaces. */
export const readReplacingMarks = ({
	selection: { $from, $to, empty },
	storedMarks,
}: EditorState): readonly Mark[] =>
	storedMarks ?? (empty ? $from.marks() : ($from.marksAcross($to) ?? []));
