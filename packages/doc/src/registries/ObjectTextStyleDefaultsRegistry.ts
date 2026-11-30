import type { ObjectFeatures } from "../model/objects/types/ObjectFeatures";
import type { ObjectType } from "../model/objects/types/ObjectType";
import type {
	TextSlot,
	TextSlotStyle,
} from "../model/objects/types/text/TextSlot";
import type { ObjectTextSlotStyleDefaults } from "../plugin/ObjectTextSlotStyleDefaults";
import { resolveTextSlotStyle } from "../rules/text/style/resolveTextSlotStyle";
import {
	extractTextSlotStyleDefaults,
	pickTextStyleDefaults,
	readDeclaredSlotStyle,
	textStyleDefaultKeys,
} from "../rules/text/style/textSlotStyleDefaults";

/**
 * Per-type, per-slot text-style defaults: what a slot field falls back to when
 * the author left it unset. Registered from each type's own declaration
 * (`extractTextSlotStyleDefaults`) so the answer is the type's own, and read by
 * every side that draws, edits, measures or reports a text style.
 *
 * A type registered here contributes nothing to what is saved: the resolution
 * happens per read (`resolveTextSlotStyle`) and never writes back into the doc or
 * the state, so a field the author omitted stays omitted on the next save.
 *
 * A type or slot absent from the registry resolves to the slot's own fields
 * alone, which leaves the shared components' last resort (TEXT_STYLE_FALLBACK)
 * in charge.
 */
export class ObjectTextStyleDefaultsRegistry {
	private readonly defaultsByType = new Map<
		ObjectType,
		ObjectTextSlotStyleDefaults
	>();

	/**
	 * What {@link pickTextStyleDefaults} took out of each style a function
	 * `byTextSlot` gave, keyed by that style, so a style that is one shared
	 * constant reads back as one object however often it is asked for, as a map
	 * entry picked at registration does.
	 */
	private readonly pickedTextStyleDefaultsCache = new WeakMap<
		TextSlotStyle,
		TextSlotStyle | undefined
	>();

	/**
	 * The style fields of a style a function `byTextSlot` gave, picked as a map
	 * entry is at registration: from the cache when this style was picked before,
	 * otherwise picked now and cached. Undefined when it sets no style field.
	 */
	private readonly readPickedTextStyleDefaults = (
		slotStyle: TextSlotStyle,
	): TextSlotStyle | undefined => {
		if (this.pickedTextStyleDefaultsCache.has(slotStyle)) {
			return this.pickedTextStyleDefaultsCache.get(slotStyle);
		}
		const picked = pickTextStyleDefaults(
			slotStyle,
			textStyleDefaultKeys("slots"),
		);
		this.pickedTextStyleDefaultsCache.set(slotStyle, picked);
		return picked;
	};

	register(type: ObjectType, defaults: ObjectTextSlotStyleDefaults): void {
		this.defaultsByType.set(type, defaults);
	}

	/**
	 * Registers whatever text-style defaults a type's definition declares
	 * ({@link extractTextSlotStyleDefaults}); a definition declaring none leaves
	 * the registry as it was.
	 *
	 * @param type - The object type the definition describes
	 * @param definition - The declaring half of an ObjectDocDefinition: its features, creation defaults and text-style declaration
	 */
	registerDefinition(
		type: ObjectType,
		definition: {
			features: ObjectFeatures;
			defaults?: Readonly<Record<string, unknown>>;
			textSlotStyleDefaults?: ObjectTextSlotStyleDefaults;
		},
	): void {
		const defaults = extractTextSlotStyleDefaults(
			definition.features,
			definition.defaults,
			definition.textSlotStyleDefaults,
		);
		if (defaults !== undefined) {
			this.register(type, defaults);
		}
	}

	/**
	 * The defaults of one slot, or undefined when the type declares none for it
	 * through either field of {@link ObjectTextSlotStyleDefaults}, read in the
	 * order `readTextSlotStyleDefaults` reads one, the style a function
	 * gives picked to the style fields.
	 *
	 * @param type - The object type the slot belongs to
	 * @param slotId - Which slot; a root-form type's single slot is BODY_TEXT_SLOT_ID. Its own entry in `byTextSlot` wins over `everyTextSlot`
	 * @returns The registered entry itself, or for a function `byTextSlot` the picked style — the same object on every read of one style it gives
	 */
	get(type: ObjectType, slotId: string): TextSlotStyle | undefined {
		return readDeclaredSlotStyle(
			this.defaultsByType.get(type),
			slotId,
			this.readPickedTextStyleDefaults,
		);
	}

	/**
	 * The styling one slot of the given type is drawn with: the slot's own fields
	 * over that slot's defaults (see {@link resolveTextSlotStyle}).
	 *
	 * @param type - The object type the slot belongs to; one with nothing registered contributes no defaults
	 * @param slotId - Which slot the defaults are taken from; a slot the type declares none for contributes none
	 * @param slot - The slot, or its style half; undefined yields the slot's defaults alone
	 * @returns A style object; a field neither side sets stays absent
	 */
	resolveTextSlotStyle(
		type: ObjectType,
		slotId: string,
		slot: TextSlot | TextSlotStyle | undefined,
	): TextSlotStyle {
		return resolveTextSlotStyle(this.get(type, slotId), slot);
	}

	clear(): void {
		this.defaultsByType.clear();
	}
}

export const createObjectTextStyleDefaultsRegistry =
	(): ObjectTextStyleDefaultsRegistry => new ObjectTextStyleDefaultsRegistry();
