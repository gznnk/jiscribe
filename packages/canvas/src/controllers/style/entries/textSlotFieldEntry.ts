import { readResolvedSlotField, textSlotEntry } from "./textSlotEntry";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { StyleEntry } from "../StyleEntry";
import type {
	StyleIntentValueType,
	TextSlotStyleIntentKind,
} from "../StyleIntent";

/**
 * An intent stored as one field of the text slots — where a shape's typography
 * lives, there being no shape-wide copy of it (TextSlots). The plain case: the
 * value lands on the slot and nowhere else, which is what the fields that place
 * the whole block (the alignments) do, having nothing smaller to apply to.
 *
 * A field a stretch of characters can carry on its own (the inline half of a
 * slot's typography, InlineTextStyle) takes `runOrTextSlotEntry` instead, which
 * also has to answer for the runs that override it.
 *
 * @param field - The slot field written and read, one the text-style defaults answer for; its name is the intent's, and fixes the value type (StyleIntentValueType)
 * @returns The pair, writing `value` as-is and reporting one value per addressed slot (resolveTextSlotIds)
 * @template TState - The state the entry is written against
 * @template K - The field, which decides the value type
 */
export const textSlotFieldEntry = <
	TState extends ObjectState,
	K extends TextSlotStyleIntentKind,
>(
	field: K,
): StyleEntry<TState, StyleIntentValueType<K>> =>
	textSlotEntry<TState, StyleIntentValueType<K>>(
		(slot, value) =>
			Object.is((slot as Record<string, unknown>)[field], value)
				? slot
				: { ...slot, [field]: value },
		readResolvedSlotField(field),
	);
