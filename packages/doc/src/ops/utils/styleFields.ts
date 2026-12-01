import { isObject } from "@jiscribe/basic-validators";

import {
	ARROW_STYLE_KEYS,
	type ArrowStyleDoc,
} from "../../model/objects/base/ArrowStyleDoc";
import {
	FILL_STYLE_KEYS,
	type FillStyleDoc,
} from "../../model/objects/base/FillStyleDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import {
	RADIUS_STYLE_KEYS,
	type RadiusStyleDoc,
} from "../../model/objects/base/RadiusStyleDoc";
import {
	STROKE_STYLE_KEYS,
	type StrokeStyleDoc,
} from "../../model/objects/base/StrokeStyleDoc";
import {
	LABEL_TEXT_KEYS,
	type LabelTextStyleDoc,
} from "../../model/objects/base/TextStyleDoc";
import { ConnectorFeatures } from "../../model/objects/connector/ConnectorDoc";
import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";
import type { InlineTextStyle } from "../../model/objects/types/text/InlineTextStyle";
import { TEXT_INLINE_STYLE_KEYS } from "../../model/objects/types/text/InlineTextStyle";
import { isStyledRichText } from "../../model/objects/types/text/RichText";
import {
	isTextRows,
	TEXT_SLOT_STYLE_KEYS,
	type TextSlot,
} from "../../model/objects/types/text/TextSlot";
import {
	hasLabelFill,
	isSingleBodyText,
	textStyleKeysOf,
} from "../../model/objects/types/text/TextType";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { isConnectorObject } from "../../rules/connector/isConnectorObject";
import { clearInlineStyleFromRuns } from "../../rules/text/rich/richText";
import {
	validateArrowFields,
	validateFillStyleFields,
	validateRadiusStyleFields,
	validateStrokeStyleFields,
} from "../../validators/fieldGroups/validateStyleFields";
import {
	validateLabelTextFields,
	validateTextSlotStyleFields,
} from "../../validators/fieldGroups/validateTextFields";
import { DocOperationError } from "../errors";

/**
 * Every styling property the doc-ops can set, gathered from the same style groups the
 * per-type docs mix in. Which of them an object actually accepts follows its
 * `features` — `fill` needs `features.fill`, the typography needs `features.text`,
 * `labelFill` needs `features.text: "label"` (hasLabelFill), and so on — and the rest are reported
 * back as ignored rather than written blindly.
 */
export type StyleParams = FillStyleDoc &
	StrokeStyleDoc &
	RadiusStyleDoc &
	ArrowStyleDoc &
	Omit<TextSlot, "text"> &
	Pick<LabelTextStyleDoc, (typeof LABEL_TEXT_KEYS)[number]>;

/**
 * The style a connector's label takes from {@link StyleParams}: its box's `fill`
 * and what its `"pathLabel"` text takes. The label's border is not among them,
 * the stroke group being the line's (see applyStyle).
 */
const CONNECTOR_LABEL_STYLE_KEYS: readonly (keyof StyleParams)[] = [
	"fill",
	...textStyleKeysOf(ConnectorFeatures.text),
];

/**
 * Every property name {@link StyleParams} covers. Exported because an op taking
 * properties of its own has to know which names this already speaks for.
 */
export const ALL_STYLE_KEYS = [
	...FILL_STYLE_KEYS,
	...STROKE_STYLE_KEYS,
	...RADIUS_STYLE_KEYS,
	...ARROW_STYLE_KEYS,
	...TEXT_SLOT_STYLE_KEYS,
	...LABEL_TEXT_KEYS,
] as const satisfies readonly (keyof StyleParams)[];

/** The property names `style` actually asks for, in declaration order. */
export const requestedStyleKeys = (style: StyleParams): string[] =>
	ALL_STYLE_KEYS.filter((key) => style[key] !== undefined);

/**
 * The non-typographic style keys `features` admits, in declaration order: the
 * shape's own groups, and the background a `text: "label"` caption is painted on
 * (hasLabelFill).
 */
const shapeStyleKeys = (
	features: ObjectFeatures | undefined,
): (keyof StyleParams)[] => [
	...(features?.fill === true ? FILL_STYLE_KEYS : []),
	...(features?.stroke === true ? STROKE_STYLE_KEYS : []),
	...(features?.radius === true ? RADIUS_STYLE_KEYS : []),
	...(features?.arrow === true ? ARROW_STYLE_KEYS : []),
	...(hasLabelFill(features?.text) ? LABEL_TEXT_KEYS : []),
];

/**
 * The style property names an object of this type can be given, in declaration order.
 * Read off the same `features` {@link applyStyle} writes by, so a caller refusing what
 * would be dropped cannot drift from what is actually written.
 *
 * @param definition - The type's own definition; `undefined` admits nothing. A connector
 *   is not described by this — {@link applyStyle} styles one as the line it is, from the
 *   object rather than from its features
 * @returns The admitted names, empty for a type whose features carry no styling
 */
export const applicableStyleKeys = (
	definition: ObjectDocDefinition | undefined,
): string[] => [
	...shapeStyleKeys(definition?.features),
	...textStyleKeysOf(definition?.features.text),
];

/** Copy the requested subset of `keys` onto `target`, returning the keys written. */
const applyKeys = (
	target: Record<string, unknown>,
	style: StyleParams,
	keys: readonly (keyof StyleParams)[],
): string[] =>
	keys.flatMap((key) => {
		const value = style[key];
		if (value === undefined) {
			return [];
		}
		target[key] = value;
		return [key];
	});

/**
 * Drops the styling just applied to a whole text from the runs it was overridden
 * in, so the new value actually shows: a property set on the shape wins over the
 * ranges it was set on part of the text, rather than leaving them untouched and
 * the shape looking unchanged. Only the applied properties are dropped — the rest
 * of a run's styling stays.
 *
 * @param target - The slot (or single-body object) whose text is rewritten in place
 * @param appliedKeys - The style keys just written; the ones that cannot appear on a run are ignored
 */
const dropAppliedRunStyle = (
	target: Record<string, unknown>,
	appliedKeys: readonly string[],
): void => {
	const inlineKeys = appliedKeys.filter((key) =>
		(TEXT_INLINE_STYLE_KEYS as readonly string[]).includes(key),
	) as (keyof InlineTextStyle)[];
	if (inlineKeys.length === 0) {
		return;
	}
	const content = target.text;
	// A row-partitioned slot is stripped row by row, each row being a body of its own.
	if (isTextRows(content)) {
		target.text = content.map((row) =>
			clearInlineStyleFromRuns(row, inlineKeys),
		);
	} else if (isStyledRichText(content)) {
		target.text = clearInlineStyleFromRuns(content, inlineKeys);
	}
};

/** The slot objects of a `text: "slots"` doc, whose typography lives per slot. */
const readTextSlots = (object: ObjectRecord): Record<string, unknown>[] => {
	const slots = object.text;
	if (typeof slots !== "object" || slots === null) {
		return [];
	}
	return Object.values(slots).filter(
		(slot): slot is Record<string, unknown> =>
			typeof slot === "object" && slot !== null,
	);
};

/**
 * Refuses a style whose values the document could not hold, before anything is written.
 *
 * The constraints are not restated here: the same functions the parser validates a written
 * document with are run against the requested properties. Anything that passes is therefore
 * something a re-parse accepts, and a constraint that changes there changes here too.
 *
 * Without this, a malformed value reaches the object and is only caught when the document is
 * next parsed — which is a save away for a host that writes files, and never for one that
 * holds a document in memory. It also breaks what every op promises: that a call which
 * throws leaves the document exactly as it was.
 *
 * @param style - The requested properties; only the ones actually asked for are examined,
 *   an explicit `undefined` counting as not asked for
 * @throws {@link DocOperationError} naming every property that cannot be written, before
 *   anything is
 */
const requireValidStyle = (style: StyleParams): void => {
	const requested: Record<string, unknown> = {};
	for (const key of requestedStyleKeys(style)) {
		requested[key] = style[key as keyof StyleParams];
	}

	const diagnostics = [
		...validateFillStyleFields(requested, ""),
		...validateStrokeStyleFields(requested, ""),
		...validateRadiusStyleFields(requested, ""),
		...validateArrowFields(requested, ""),
		...validateTextSlotStyleFields(requested, ""),
		...validateLabelTextFields(requested, ""),
	];
	if (diagnostics.length === 0) {
		return;
	}
	// Paths are built as `${path}.${name}` and the path here is the style itself, so the
	// leading dot is what is left of the empty prefix
	throw new DocOperationError(
		diagnostics
			.map(({ path, message }) => `${path.replace(/^\./, "")}: ${message}`)
			.join("; "),
	);
};

/**
 * Write the styling an object supports and report the rest, mutating the object in place.
 * Shared by `setStyle` and by `addObject`, which styles what the factory just built.
 *
 * A connector is styled as the line it is: the stroke group draws the line itself, while
 * `fill` and the typography go to its label (and are ignored when it has none, since a
 * label is created by giving it text). Its label border is not reachable from here — the
 * stroke group is already spoken for by the line — and neither is `labelFill`, which
 * names a `text: "label"` caption's background: the label's own is `fill`.
 *
 * @param object - Mutated in place
 * @param style - Properties to set; an omitted one is left as it is, and there is no way
 *   to unset a property back to its default
 * @param definition - The object's own definition, whose `features` decide what applies
 * @returns The requested property names this object type has no place for, in declaration
 *   order; empty when everything applied
 */
export const applyStyle = (
	object: ObjectRecord,
	style: StyleParams,
	definition: ObjectDocDefinition | undefined,
): string[] => {
	requireValidStyle(style);
	const appliedKeys = new Set<string>();

	if (isConnectorObject(object)) {
		// The arrowheads belong to the line, the same as its stroke.
		applyKeys(object, style, [
			...STROKE_STYLE_KEYS,
			...ARROW_STYLE_KEYS,
		]).forEach((key) => appliedKeys.add(key));
		const label = object.label;
		if (isObject(label)) {
			const written = applyKeys(label, style, CONNECTOR_LABEL_STYLE_KEYS);
			written.forEach((key) => appliedKeys.add(key));
			dropAppliedRunStyle(label, written);
		}
	} else {
		const features = definition?.features;
		applyKeys(object, style, shapeStyleKeys(features)).forEach((key) =>
			appliedKeys.add(key),
		);

		if (isSingleBodyText(features?.text)) {
			const written = applyKeys(object, style, textStyleKeysOf(features?.text));
			written.forEach((key) => appliedKeys.add(key));
			dropAppliedRunStyle(object, written);
		} else if (features?.text === "slots") {
			// Typography is stored per slot, so styling the shape means styling all of them.
			for (const slot of readTextSlots(object)) {
				const written = applyKeys(slot, style, TEXT_SLOT_STYLE_KEYS);
				written.forEach((key) => appliedKeys.add(key));
				dropAppliedRunStyle(slot, written);
			}
		}
	}

	return requestedStyleKeys(style).filter((key) => !appliedKeys.has(key));
};
