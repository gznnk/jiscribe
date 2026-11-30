import { TEXT_SLOT_STYLE_KEYS } from "../../../model/objects/types/text/TextSlot";
import type {
	TextSlot,
	TextSlotStyle,
} from "../../../model/objects/types/text/TextSlot";
import { pickDefined } from "../../../model/objects/utils/pickDefined";

/**
 * Copies the style fields that are actually set, so a merge target gains no
 * `undefined`-valued keys that would shadow what it falls back to.
 *
 * @param source - Any slot or slot style; its content field is dropped either way
 * @returns A style object holding only the fields `source` sets, `{}` for none
 */
export const pickDefinedTextSlotStyle = (
	source: TextSlot | TextSlotStyle,
): TextSlotStyle => pickDefined(source, TEXT_SLOT_STYLE_KEYS);

/**
 * The styling one slot is actually drawn with: what the slot itself sets, over
 * the defaults its object type declares. Every side that reads a style field off
 * a slot — the overlay, the editor, text measurement, the menus — resolves it
 * through here, so a field the author left unset reads the same everywhere
 * (ObjectTextStyleDefaultsRegistry).
 *
 * Neither input is materialized into the doc or the state: the result is built
 * per read, which is what keeps "unset" distinguishable from "set to the default"
 * in a saved document.
 *
 * @param defaults - The type's text-style defaults; undefined for a type that declares none, which yields the slot's own fields alone
 * @param slot - The slot, or its style half; undefined yields `defaults` as they are
 * @returns A style object; a field neither side sets stays absent, for the caller's own last resort (TEXT_STYLE_FALLBACK)
 */
export const resolveTextSlotStyle = (
	defaults: TextSlotStyle | undefined,
	slot: TextSlot | TextSlotStyle | undefined,
): TextSlotStyle => ({
	...defaults,
	...(slot === undefined ? undefined : pickDefinedTextSlotStyle(slot)),
});
