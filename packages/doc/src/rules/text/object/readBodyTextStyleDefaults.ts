import type { TextSlotStyle } from "../../../model/objects/types/text/TextSlot";
import { BODY_TEXT_SLOT_ID } from "../../../model/objects/types/text/TextSlot";
import type { ObjectDocDefinition } from "../../../plugin/ObjectDocDefinition";
import {
	extractTextSlotStyleDefaults,
	readTextSlotStyleDefaults,
} from "../style/textSlotStyleDefaults";

/**
 * The type's own defaults for its body slot, read off its definition in the order the
 * canvas's ObjectTextStyleDefaultsRegistry reads a registered one; undefined for a
 * type that declares none.
 */
export const readBodyTextStyleDefaults = (
	definition: ObjectDocDefinition,
): TextSlotStyle | undefined =>
	readTextSlotStyleDefaults(
		extractTextSlotStyleDefaults(definition.features, definition.defaults),
		BODY_TEXT_SLOT_ID,
	);
