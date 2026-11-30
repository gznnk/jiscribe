import type { Dimensions } from "@jiscribe/geometry";

import { TEXT_DOC_DEFAULTS } from "../../../model/objects/primitives/TextDoc";
import { isRichText } from "../../../model/objects/types/text/RichText";
import { readTextMeasurementGeneration } from "../../../rules/text/measure/textMeasurementSlot";
import { calcTextObjectFrameSize } from "../../../rules/text/object/calcTextObjectFrameSize";
import { resolveDocBodyFont } from "../../../rules/text/object/resolveDocBodyFont";

/**
 * How many measured text boxes {@link measuredSizeCache} holds before it lets go of
 * the one used least recently. Enough for every text of a long document at once,
 * so settling its flows after an edit measures only the text the edit changed.
 */
export const TEXT_SIZE_CACHE_CAPACITY = 2000;

/**
 * Text boxes already measured, keyed by everything the measurement reads — the
 * text, the resolved font and the wrap width — and held with the measurement
 * generation they were taken under. Keyed by content rather than by the doc
 * object: a host applying ops to a copy of its document (a structuredClone'd
 * draft) hands over new objects for the same texts on every call. A Map keeps
 * insertion order, which is what lets the least recently used entry be the first
 * one.
 */
const measuredSizeCache = new Map<
	string,
	{ generation: number; size: Dimensions }
>();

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
	// Taken out either way: a hit goes back in at the most recent end, a stale one is replaced.
	measuredSizeCache.delete(key);
	if (cached !== undefined && cached.generation === generation) {
		measuredSizeCache.set(key, cached);
		return { ...cached.size };
	}
	const size = calcTextObjectFrameSize(text, font, blockWidth);
	measuredSizeCache.set(key, { generation, size });
	if (measuredSizeCache.size > TEXT_SIZE_CACHE_CAPACITY) {
		measuredSizeCache.delete(measuredSizeCache.keys().next().value as string);
	}
	return { ...size };
};
