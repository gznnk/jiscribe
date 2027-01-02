import {
	pickTextStyleDefaults,
	textStyleDefaultKeys,
} from "./textSlotStyleDefaults";
import type { TextSlotStyle } from "../../../model/objects/types/text/TextSlot";

/**
 * What {@link pickTextStyleDefaults} took out of each style, by the owner that
 * asked and then by the style. Weak on both, so an entry lives as long as the
 * shorter-lived of the two.
 */
const pickedStylesByOwner = new WeakMap<
	object,
	WeakMap<TextSlotStyle, TextSlotStyle | undefined>
>();

/**
 * The style fields of a style a function `byTextSlot` gave, picked as a map entry
 * is at registration ({@link pickTextStyleDefaults} with the `"slots"` keys). A
 * style that is one shared constant reads back as one object however often it is
 * asked for, as a map entry picked at registration does.
 *
 * The last pick stands for as long as the owner and the style are the same two
 * objects, so a write in place to the style goes unnoticed.
 *
 * @param owner - The registry asking; two owners are never handed the same picked object
 * @param slotStyle - The style as the function gave it, whose identity is the cache key
 * @returns The picked style, the same object for the same owner and style; undefined when it sets no style field
 */
export const readCachedPickedTextStyleDefaults = (
	owner: object,
	slotStyle: TextSlotStyle,
): TextSlotStyle | undefined => {
	let pickedStyles = pickedStylesByOwner.get(owner);
	if (pickedStyles === undefined) {
		pickedStyles = new WeakMap();
		pickedStylesByOwner.set(owner, pickedStyles);
	}
	// Asked with has, undefined being an answer worth keeping.
	if (pickedStyles.has(slotStyle)) {
		return pickedStyles.get(slotStyle);
	}
	const picked = pickTextStyleDefaults(
		slotStyle,
		textStyleDefaultKeys("slots"),
	);
	pickedStyles.set(slotStyle, picked);
	return picked;
};
