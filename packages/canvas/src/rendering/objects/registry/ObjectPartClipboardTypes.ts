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
	 * type while the OS clipboard still holds `text`. It has to come through
	 * `JSON.stringify` and `JSON.parse` unchanged — plain objects, arrays,
	 * strings, finite numbers, booleans and null — since it is to travel between
	 * windows inside the clipboard. Omitted = `text` says everything.
	 */
	data?: unknown;
};

/** What a paste hands a part kind's `paste`. */
export type ObjectPartPasteContent = {
	/**
	 * The text a copy from the same type wrote, as that copy wrote it, whenever
	 * `data` is set (also when the OS clipboard could not be read); otherwise the
	 * OS clipboard's text/plain, line endings as the OS gave them (`\r\n` on
	 * Windows). `""` only as the text a copy from the same type wrote: an empty
	 * clipboard from elsewhere pastes nothing.
	 */
	text: string;
	/**
	 * The `data` a copy from a part of an object of the same type put on the
	 * clipboard, while the OS clipboard still holds the `text` that copy wrote,
	 * or the OS clipboard could not be read; undefined otherwise. Untrusted in
	 * shape: the receiving kind validates it before reading it.
	 */
	data?: unknown;
	/**
	 * The kind `data` was copied from, set exactly when `data` is. The receiving
	 * kind decides what another kind's `data` means to it.
	 */
	sourcePartKind?: string;
};
