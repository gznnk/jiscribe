import type { TextSlotStyle } from "../model/objects/types/text/TextSlot";

/**
 * A type's text-style defaults, in the two kinds a type may have: named slots it
 * knows the ids of, and one entry for every slot at once. They are separate
 * fields rather than one map keyed by slot id, so that neither kind has to
 * reserve an id the other could not then be a slot of.
 *
 * A root-form type (`"body"` / `"source"` / `"label"` / `"innerLabel"`) declares `byTextSlot` under the one key
 * every single-text shape holds (`BODY_TEXT_SLOT_ID`). A `"slots"` type
 * declares `byTextSlot` for the slots of its own fixed set, a slot left out
 * contributing no defaults; one whose slot set is not fixed — a table's cells are
 * one per row × column, so there is no list of ids — declares `everyTextSlot`
 * instead, which every slot without its own entry falls back to. One whose slot
 * ids are not fixed but still say the slot's role (`col:<i>:key`) declares
 * `byTextSlot` as a function of the id.
 */
export type ObjectTextSlotStyleDefaults = Readonly<{
	/**
	 * Defaults of the slots the type names: a map keyed by slot id, or a function
	 * giving the style for one id (undefined for a slot it has none for). A
	 * function sees the id alone, never the object, and has to be pure: the same
	 * style for the same id and no side effect, at best one shared constant per
	 * role, since a reader may compare styles by reference. A map is narrowed to
	 * the style fields at registration, a function's style by the registry as it is
	 * read.
	 */
	byTextSlot?:
		| Readonly<Record<string, TextSlotStyle>>
		| ((slotId: string) => TextSlotStyle | undefined);
	/** Defaults every slot without an entry of its own falls back to. */
	everyTextSlot?: TextSlotStyle;
}>;
