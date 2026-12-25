/**
 * Tells a change of what the file says from one of how it is laid out, free of
 * VSCode like selfWriteTracker.
 *
 * VSCode itself edits a file as it is saved (`files.insertFinalNewline`, a
 * formatter). Taken for an outside change, that would send the canvas the document
 * it already has and refuse the commit made during the save. So the provider
 * compares what the file says, as JSON, with what it is known to have said last:
 * the newer of the editor's own last write and the document last sent to the
 * Webview. The last write alone will not do. After an undo has sent the canvas the
 * document before it, a redo brings that very write back, and it is news to the
 * canvas.
 */

import { isSameJsonValue } from "@jiscribe/doc";

/** What one editor's file last said, on this side; see the module comment. */
export interface KnownContent {
	/**
	 * Note what the file says now.
	 *
	 * @param documentText - the document's full text, as sent to the Webview or as
	 *   an own write left it; a commit that is only held or queued is not in the
	 *   file and must not be noted
	 */
	note(documentText: string): void;
	/**
	 * Whether a changed text says what the noted one does.
	 *
	 * @param documentText - the document's full text after the change
	 * @returns false when either is no JSON, whatever the other is, and before
	 *   anything was noted
	 */
	isSame(documentText: string): boolean;
}

/** Create the record for one editor; it starts with nothing noted. */
export function createKnownContent(): KnownContent {
	// Parsed on the first comparison: a write is noted once a commit and compared
	// with only when something else changes the file.
	let known: { text: string; parsed?: { value: unknown } | null } | null = null;

	return {
		note(documentText) {
			known = { text: documentText };
		},

		isSame(documentText) {
			if (known === null) {
				return false;
			}
			if (known.parsed === undefined) {
				known.parsed = parseJson(known.text);
			}
			if (known.parsed === null) {
				return false;
			}
			if (known.text === documentText) {
				return true;
			}
			const parsed = parseJson(documentText);
			return (
				parsed !== null && isSameJsonValue(known.parsed.value, parsed.value)
			);
		},
	};
}

/** Parse a JSON text; null when it is none. */
function parseJson(text: string): { value: unknown } | null {
	try {
		return { value: JSON.parse(text) as unknown };
	} catch {
		return null;
	}
}
