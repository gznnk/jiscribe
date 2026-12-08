import type { ObjectFeatures } from "../../../model/objects/types/ObjectFeatures";
import type { TextSlotStyle } from "../../../model/objects/types/text/TextSlot";
import { BODY_TEXT_SLOT_ID } from "../../../model/objects/types/text/TextSlot";
import type { TextType } from "../../../model/objects/types/text/TextType";
import {
	isSingleBodyText,
	textStyleKeysOf,
} from "../../../model/objects/types/text/TextType";
import { pickDefined } from "../../../model/objects/utils/pickDefined";
import type { ObjectTextSlotStyleDefaults } from "../../../plugin/ObjectTextSlotStyleDefaults";

/**
 * The style fields a type's defaults are read for: what its text type accepts
 * at all ({@link textStyleKeysOf}), less `fontFamily`.
 *
 * `fontFamily` is deliberately left out. A type's default family is a
 * creation-time value the factory writes into the doc, while an unset family
 * resolves to DEFAULT_FONT_FAMILY wherever it is drawn or measured. Reading a
 * type's own default here would make a hand-authored doc of that type resolve to
 * a different family than every other unstyled slot on the canvas.
 */
export const textStyleDefaultKeys = (
	textType: TextType | undefined,
): (keyof TextSlotStyle)[] =>
	textStyleKeysOf(textType).filter((key) => key !== "fontFamily");

/**
 * The fields of `style` a slot default may set (`styleKeys`, from
 * {@link textStyleDefaultKeys}); undefined when it sets none of them.
 */
export const pickTextStyleDefaults = (
	style: TextSlotStyle,
	styleKeys: (keyof TextSlotStyle)[],
): TextSlotStyle | undefined => {
	const picked = pickDefined(style, styleKeys);
	return Object.keys(picked).length > 0 ? picked : undefined;
};

/**
 * One slot's defaults read off a declaration, the style a function `byTextSlot`
 * gives for the slot put through `readSlotStyle` first: the slot's own entry (or
 * the function's style) or else `everyTextSlot`, the two never merged. The one
 * statement of that order, read as declared by {@link readTextSlotStyleDefaults}
 * and picked by the registry.
 */
export const readDeclaredSlotStyle = (
	defaults: ObjectTextSlotStyleDefaults | undefined,
	slotId: string,
	readSlotStyle: (slotStyle: TextSlotStyle) => TextSlotStyle | undefined,
): TextSlotStyle | undefined => {
	const byTextSlot = defaults?.byTextSlot;
	if (typeof byTextSlot === "function") {
		const slotStyle = byTextSlot(slotId);
		return (
			(slotStyle === undefined ? undefined : readSlotStyle(slotStyle)) ??
			defaults?.everyTextSlot
		);
	}
	return byTextSlot?.[slotId] ?? defaults?.everyTextSlot;
};

/** The style a function `byTextSlot` gives, taken as declared. */
const readSlotStyleAsDeclared = (slotStyle: TextSlotStyle): TextSlotStyle =>
	slotStyle;

/**
 * One slot's defaults read off a declaration, in the order every reader lays
 * them: the slot's own `byTextSlot` entry, or else `everyTextSlot`. A type that
 * resolves its own slots headlessly (a layout measuring a document) reads its
 * declaration through this, in the order the registry's `get` reads a registered
 * one, so the two cannot drift apart. Pure as long as the declaration's function
 * `byTextSlot` is.
 *
 * @param defaults - The type's declaration, or undefined for a type that declares none
 * @param slotId - Which slot; its own entry in `byTextSlot` (or the style a function gives for it) wins over `everyTextSlot`, the two never merged
 * @returns The declared object itself, a function's style included, as declared and not narrowed (the registry picks the style fields of the ones it is asked for); undefined when nothing is declared for the slot
 */
export const readTextSlotStyleDefaults = (
	defaults: ObjectTextSlotStyleDefaults | undefined,
	slotId: string,
): TextSlotStyle | undefined =>
	readDeclaredSlotStyle(defaults, slotId, readSlotStyleAsDeclared);

/** A `byTextSlot` map narrowed to `styleKeys`, a slot setting none dropped; undefined when none is left. */
const narrowTextSlotStyleMap = (
	byTextSlot: Readonly<Record<string, TextSlotStyle>>,
	styleKeys: (keyof TextSlotStyle)[],
): Record<string, TextSlotStyle> | undefined => {
	const narrowed: Record<string, TextSlotStyle> = {};
	for (const [slotId, slotDefaults] of Object.entries(byTextSlot)) {
		const style = pickTextStyleDefaults(slotDefaults, styleKeys);
		if (style !== undefined) {
			narrowed[slotId] = style;
		}
	}
	return Object.keys(narrowed).length > 0 ? narrowed : undefined;
};

/**
 * The per-slot draw-time defaults of one type, from whichever of its two
 * declarations applies.
 *
 * A root-form type (`features.text: "body"` / `"source"` / `"label"` / `"innerLabel"`) is read out of the
 * creation defaults it already declares (`ObjectDocDefinition.defaults`), which
 * spell the single body's styling out flat on the doc (TextStyleDoc) — exactly
 * one slot's worth — so a type gets its draw-time defaults from the same place
 * its factory materializes them from and the two cannot diverge. A `"source"`
 * type is read for the narrower set its text type accepts, so an emphasis value left
 * in its creation defaults contributes nothing. A `"slots"` type styles each slot
 * on its own, which no flat doc field can hold, so it declares them itself
 * (`ObjectDocDefinition.textSlotStyleDefaults`; the record's
 * RECORD_TEXT_SLOT_STYLE_DEFAULTS_BY_ID under `byTextSlot`), and so does a
 * `"pathLabel"` type, whose text the doc holds nested rather than flat (the
 * connector's, under its label's slot id), read for the fields its text type takes.
 *
 * @param features - The type's feature flags; one with no text at all yields undefined
 * @param defaults - The type's creation defaults (its `*_DOC_DEFAULTS`); read for a root-form type only, undefined for a type that declares none
 * @param slotStyleDefaults - The type's per-slot declaration; read for a `"slots"` or `"pathLabel"` type only, undefined for a type that declares none
 * @returns The defaults in the same two-field shape, each map narrowed to the style fields and dropped when it sets none, a function `byTextSlot` carried as declared; undefined when nothing is left — the value `register` is meant to be handed
 */
export const extractTextSlotStyleDefaults = (
	features: ObjectFeatures,
	defaults: Readonly<Record<string, unknown>> | undefined,
	slotStyleDefaults?: ObjectTextSlotStyleDefaults,
): ObjectTextSlotStyleDefaults | undefined => {
	if (isSingleBodyText(features.text)) {
		if (defaults === undefined) {
			return undefined;
		}
		// A root-form type spells the body's styling out flat on the doc, so its
		// creation defaults are read as that doc's style half.
		const bodyDefaults: Readonly<TextSlotStyle> = defaults;
		const bodyStyle = pickDefined(
			bodyDefaults,
			textStyleDefaultKeys(features.text),
		);
		return Object.keys(bodyStyle).length === 0
			? undefined
			: { byTextSlot: { [BODY_TEXT_SLOT_ID]: bodyStyle } };
	}
	if (
		(features.text !== "slots" && features.text !== "pathLabel") ||
		slotStyleDefaults === undefined
	) {
		return undefined;
	}
	const styleKeys = textStyleDefaultKeys(features.text);
	const declaredByTextSlot = slotStyleDefaults.byTextSlot;
	const byTextSlot: ObjectTextSlotStyleDefaults["byTextSlot"] =
		typeof declaredByTextSlot === "function"
			? declaredByTextSlot
			: narrowTextSlotStyleMap(declaredByTextSlot ?? {}, styleKeys);
	const everyTextSlot =
		slotStyleDefaults.everyTextSlot === undefined
			? undefined
			: pickTextStyleDefaults(slotStyleDefaults.everyTextSlot, styleKeys);
	if (byTextSlot === undefined && everyTextSlot === undefined) {
		return undefined;
	}
	return {
		...(byTextSlot !== undefined && { byTextSlot }),
		...(everyTextSlot !== undefined && { everyTextSlot }),
	};
};
