import type { Dimensions } from "@jiscribe/geometry";

import { calcLabelTextBoxSize } from "./calcLabelTextBoxSize";
import type {
	TextSlot,
	TextSlotStyle,
} from "../../../model/objects/types/text/TextSlot";
import type { TextMeasureFont } from "../measure/TextMeasureFont";
import { readTextMeasurementGeneration } from "../measure/textMeasurementSlot";
import { resolveDocBodyFont } from "../object/resolveDocBodyFont";

/** One caption size, with everything it was measured from besides the body object. */
type LabelTextBoxSizeCacheEntry = {
	generation: number;
	content: Partial<TextSlot>["text"];
	font: TextMeasureFont;
	size: Dimensions;
};

/**
 * The caption sizes last measured, keyed on the body they were measured from and
 * matched on its content (by identity: every writer replaces `text` rather than
 * editing its runs) and resolved font, so a doc op that rewrites a body in place
 * misses rather than reading back the size of the text it replaced. Weak, so an
 * entry lives exactly as long as its body.
 */
const labelTextBoxSizeCache = new WeakMap<object, LabelTextBoxSizeCacheEntry>();

/** Whether `entry` was measured from exactly `content` in `font` under `generation`. */
const isEntryOf = (
	entry: LabelTextBoxSizeCacheEntry,
	content: Partial<TextSlot>["text"],
	font: TextMeasureFont,
	generation: number,
): boolean =>
	entry.generation === generation &&
	entry.content === content &&
	entry.font.fontSize === font.fontSize &&
	entry.font.fontFamily === font.fontFamily &&
	entry.font.fontWeight === font.fontWeight &&
	entry.font.fontStyle === font.fontStyle;

/**
 * {@link calcLabelTextBoxSize}, measured once per body: a move, a rotation or a
 * resize that hands the same body over measures nothing.
 *
 * The last size stands while the body is the same object with the same `text`
 * (by identity) in the same resolved font, under the same measurement generation
 * (readTextMeasurementGeneration). Assigning a field of the body is noticed;
 * editing the runs inside its `text` in place is not.
 *
 * @param body - The caption's content and styling (see calcLabelTextBoxSize), whose identity is the cache key; undefined is measured every time
 * @param typeDefaults - The type's defaults for its body slot (see calcLabelTextBoxSize); compared through the font they resolve to
 * @returns What calcLabelTextBoxSize returns, a copy the caller may write to
 */
export const readCachedLabelTextBoxSize = (
	body: Partial<TextSlot> | undefined,
	typeDefaults: TextSlotStyle | undefined,
): Dimensions => {
	if (body === undefined) {
		return calcLabelTextBoxSize(body, typeDefaults);
	}
	const font = resolveDocBodyFont(body, typeDefaults);
	const content = body.text;
	const generation = readTextMeasurementGeneration();
	const cached = labelTextBoxSizeCache.get(body);
	if (cached !== undefined && isEntryOf(cached, content, font, generation)) {
		return { ...cached.size };
	}
	const size = calcLabelTextBoxSize(body, typeDefaults);
	labelTextBoxSizeCache.set(body, { generation, content, font, size });
	return { ...size };
};
