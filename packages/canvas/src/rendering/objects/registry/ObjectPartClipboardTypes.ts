import type { ObjectPartRange } from "../../../controllers/selection/CanvasSelection";

/**
 * The picked parts a part kind's `copy` and `paste` are handed
 * (ObjectPartKindDefinition). Every id has passed the kind's `has`.
 */
export type ObjectPartPick = {
	/**
	 * The pick as the selection holds it, non-empty and in the order the gestures
	 * built it up; the last range is the active one, the one the last gesture moved.
	 */
	ranges: readonly ObjectPartRange[];
	/**
	 * Every part the ranges cover, ranges expanded through the kind's `range` or
	 * `list` and duplicates kept out (collectObjectPartIds), in the kind's own order.
	 */
	partIds: readonly string[];
};

/** What a part kind's `copy` puts on the clipboard. */
export type ObjectPartClipboardContent = {
	/**
	 * Written to the OS clipboard as text/plain, which is what another
	 * application pastes (a table writes tab-separated values). May be `""`: the
	 * copy of one empty cell.
	 */
	text: string;
	/**
	 * The type's own payload, handed back to a paste into an object of the same
	 * type. It is written to the OS clipboard beside `text`, in a format of
	 * jiscribe's own that any other application or page can read, and so reaches
	 * other tabs, windows and hosts — in Chromium-based browsers, and up to
	 * PART_CLIPBOARD_MAX_BYTES of JSON
	 * (controllers/commands/selection/PartClipboardFormat.ts); elsewhere, or
	 * larger, it stays on the screen it was copied on,
	 * handed back while the OS clipboard still holds `text`. It has to come
	 * through `JSON.stringify` and `JSON.parse` unchanged — plain objects,
	 * arrays, strings, finite numbers, booleans and null. Omitted = `text` says
	 * everything.
	 */
	data?: unknown;
	/**
	 * Written to the OS clipboard as text/html beside `text`, for spreadsheets
	 * and other applications that read styled tables (a table writes one
	 * `<table>`). Left off the clipboard when over PART_CLIPBOARD_MAX_BYTES of
	 * UTF-8 (controllers/commands/selection/PartClipboardFormat.ts), `text` still
	 * written. Omitted = no text/html.
	 */
	html?: string;
};

/** What a paste hands a part kind's `paste`. */
export type ObjectPartPasteContent = {
	/**
	 * The text the copy wrote, `\n` between lines, when the last copy was of
	 * parts of an object of the same type and the OS clipboard still holds that
	 * text (or could not be read), and when the clipboard carries a copy from the
	 * same type made on another screen. Otherwise the OS clipboard's text/plain,
	 * line endings as the OS gave them (`\r\n` on Windows). `""` only as the
	 * text a copy from the same type wrote: an empty clipboard from elsewhere
	 * pastes nothing.
	 */
	text: string;
	/**
	 * The `data` a copy from a part of an object of the same type put on the
	 * clipboard, set when `text` is the text of a copy that gave `data`;
	 * undefined otherwise. It may
	 * come from another screen or any page that writes jiscribe's clipboard
	 * format, so it is untrusted: the receiving kind validates its shape before
	 * reading it.
	 */
	data?: unknown;
	/**
	 * The kind `data` was copied from, set exactly when `data` is. The receiving
	 * kind decides what another kind's `data` means to it.
	 */
	sourcePartKind?: string;
	/**
	 * Markup the kind may read styles from, set only when `data` is not: in a
	 * paste with no `data` handed over, the `html` of the copy `text` came from
	 * when that copy was made on this screen and gave one, or else the OS
	 * clipboard's text/html — a spreadsheet's, say — up to
	 * PART_CLIPBOARD_MAX_BYTES. The text still comes from `text`. Untrusted
	 * markup: parse it inertly (DOMParser) and never insert it into a live
	 * document.
	 */
	html?: string;
};
