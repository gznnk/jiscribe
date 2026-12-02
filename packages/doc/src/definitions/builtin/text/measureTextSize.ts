import type { Dimensions } from "@jiscribe/geometry";

import { TEXT_DOC_DEFAULTS } from "../../../model/objects/primitives/TextDoc";
import { isRichText } from "../../../model/objects/types/text/RichText";
import { readTextMeasurementGeneration } from "../../../rules/text/measure/textMeasurementSlot";
import { calcTextObjectFrameSize } from "../../../rules/text/object/calcTextObjectFrameSize";
import { resolveDocBodyFont } from "../../../rules/text/object/resolveDocBodyFont";

/**
 * How many measured text boxes {@link measuredSizeCache} holds before it lets go of
 * the oldest one not read since it was last passed over. Enough for every text of a
 * long document at once, so laying out its flows after an edit measures only the text
 * the edit changed.
 */
export const TEXT_SIZE_CACHE_CAPACITY = 2000;

/**
 * Text boxes already measured, keyed by everything the measurement reads — the
 * text, the resolved font and the wrap width — and held with the measurement
 * generation they were taken under. Keyed by content rather than by the doc
 * object: a host applying ops to a copy of its document (a structuredClone'd
 * draft) hands over new objects for the same texts on every call.
 *
 * A Map keeps insertion order, so the oldest entry is the first one. A read only
 * marks its entry (`isRead`) and leaves it where it is, a Map this size being slow
 * to delete from and set again on every read; the mark is spent when the cache is
 * full ({@link evictOneSize}).
 */
const measuredSizeCache = new Map<
	string,
	{ generation: number; size: Dimensions; isRead: boolean }
>();

/**
 * Lets go of one entry of a full cache: the oldest whose mark is not set. An entry
 * read since it was last passed over is moved to the newest end with its mark
 * cleared instead, so what is in use outlives what is not.
 */
const evictOneSize = (): void => {
	// Ends within one pass over the entries: each one passed over loses its mark.
	for (const [key, entry] of measuredSizeCache) {
		measuredSizeCache.delete(key);
		if (!entry.isRead) {
			return;
		}
		entry.isRead = false;
		measuredSizeCache.set(key, entry);
	}
};

/**
 * The box a text draws, which is the whole of its size. The type's one measurement:
 * what the factory places a new text by (TextObjectFactory) and what the type's
 * `bounds` measures a saved one by (calcTextDocBounds), so the two cannot disagree
 * about where a text ends.
 *
 * TEXT_DOC_DEFAULTS stand in for the font fields the doc leaves unset: the factory's
 * doc has them merged in already, while a loaded doc states only what its file
 * states. Only the block layout wraps in a stored width — the rule
 * `TextMapper.textToState` measures a loaded doc by, so a created text and a
 * reloaded one agree on the box.
 *
 * Measured once per text, font, wrap width and measurement generation
 * ({@link measuredSizeCache}): a box measured before web fonts arrived
 * (`advanceTextMeasurementGeneration`) is measured again.
 *
 * @param doc - Any text doc, or the merged defaults a factory is about to write; `text`, `textLayout` and `width` are read for the content and the wrap, the four font fields for the measurement
 * @returns The size in local px, a fresh object on every call; a doc holding no text measures as the empty string, which still has a line's height
 */
export const measureTextSize = (
	doc: Readonly<Record<string, unknown>>,
): Dimensions => {
	const text = isRichText(doc.text) ? doc.text : "";
	const font = resolveDocBodyFont(doc, TEXT_DOC_DEFAULTS);
	const blockWidth =
		doc.textLayout === "block" && typeof doc.width === "number"
			? doc.width
			: undefined;
	const key = JSON.stringify([text, font, blockWidth ?? null]);
	const generation = readTextMeasurementGeneration();
	const cached = measuredSizeCache.get(key);
	if (cached !== undefined && cached.generation === generation) {
		cached.isRead = true;
		return { ...cached.size };
	}
	const size = calcTextObjectFrameSize(text, font, blockWidth);
	// A stale entry is taken out first, so its new size goes in at the newest end.
	measuredSizeCache.delete(key);
	measuredSizeCache.set(key, { generation, size, isRead: false });
	if (measuredSizeCache.size > TEXT_SIZE_CACHE_CAPACITY) {
		evictOneSize();
	}
	return { ...size };
};
