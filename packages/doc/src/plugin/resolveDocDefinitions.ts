import { builtinObjectDocDefinitions } from "./builtinObjectDocDefinitions";
import type { CanvasDocPlugin } from "./CanvasDocPlugin";
import type { ObjectDocDefinition } from "./ObjectDocDefinition";
import {
	isCaptionText,
	isSingleBodyText,
} from "../model/objects/types/text/TextType";

export type DocDefinitionsConfig = {
	presetDefinitions?: Readonly<Partial<Record<string, ObjectDocDefinition>>>;
	/** A full `CanvasPlugin` is assignable, its `objects` values being UI definitions that extend {@link ObjectDocDefinition}. */
	plugins?: readonly CanvasDocPlugin[];
};

/**
 * Refuses a type declaring `features.textVerticalBasis` without a single body to
 * place: the basis says which box that one body's `verticalAlign` is measured
 * against, and a type holding named slots or no text at all has no such body —
 * the field would be accepted, written, and never read.
 */
const checkTextVerticalBasisFeature = (
	type: string,
	definition: ObjectDocDefinition,
): void => {
	if (
		definition.features.textVerticalBasis === true &&
		!isSingleBodyText(definition.features.text)
	) {
		throw new Error(
			`ObjectDocDefinition "${type}": textVerticalBasis needs a single body text (features.text)`,
		);
	}
};

/**
 * Refuses a type whose single body is laid out inside its box (`features.text`
 * `"body"` / `"source"`) declaring no `textRegion`: the headless checks and the
 * auto-height measurement read the body's place from it, so a missing one would
 * leave both guessing.
 *
 * Compared against undefined rather than tested for presence:
 * `createFrameObjectDoc` writes the key whether or not the type gave one.
 */
const checkBodyTextRegion = (
	type: string,
	definition: ObjectDocDefinition,
): void => {
	const { text } = definition.features;
	if (
		(text === "body" || text === "source") &&
		definition.textRegion === undefined
	) {
		throw new Error(
			`ObjectDocDefinition "${type}": features.text "${text}" needs a textRegion, the body being laid out inside the box (calcFullBoxTextRegion for the whole of it)`,
		);
	}
};

/**
 * Refuses a caption type (`features.text: "label"` / `"innerLabel"`,
 * isCaptionText) declaring what the caption already settles or cannot work with.
 * The caption is placed on the canvas side (a `"label"` one under the box by the
 * core, calcLabelTextRegion, unless the UI definition places it; an
 * `"innerLabel"` one always by the UI definition),
 * so a `textRegion` of its own would leave two answers for where the text is; it
 * takes no `verticalAlign`, so a `textVerticalBasis` would have nothing to
 * measure; and the placement reads a stored width and height, which only a
 * `geometry: "rect"` type has.
 *
 * `textRegion` is compared against undefined rather than tested for presence:
 * `createFrameObjectDoc` writes the key whether or not the type gave one.
 */
const checkLabelTextFeature = (
	type: string,
	definition: ObjectDocDefinition,
): void => {
	const { features } = definition;
	if (!isCaptionText(features.text)) {
		return;
	}
	const textType = features.text;
	if (features.geometry !== "rect") {
		throw new Error(
			`ObjectDocDefinition "${type}": features.text "${textType}" needs geometry "rect", the caption being placed under a stored width and height (declares "${features.geometry}")`,
		);
	}
	if (features.textVerticalBasis === true) {
		throw new Error(
			`ObjectDocDefinition "${type}": features.text "${textType}" takes no verticalAlign, so textVerticalBasis has nothing to measure`,
		);
	}
	if (definition.textRegion !== undefined) {
		throw new Error(
			`ObjectDocDefinition "${type}": features.text "${textType}" has its caption placed on the canvas side (${textType === "label" ? "under the box by the core, calcLabelTextRegion, unless the UI definition places it" : "by the UI definition's textSlot part kind"}); declare no textRegion`,
		);
	}
};

/**
 * Refuses a `features.text: "pathLabel"` type that is not the connector, or that
 * declares a doc `textRegion`. The label's place is worked out from the
 * connector's routed path (its source and target), which no other type has, and
 * lies along that path rather than in a box of the object's own, so a region of
 * one would leave two answers for where the text is. A `textVerticalBasis` is
 * refused by {@link checkTextVerticalBasisFeature}, the label being no single
 * body.
 *
 * `textRegion` is compared against undefined rather than tested for presence,
 * as {@link checkLabelTextFeature} does.
 */
const checkPathLabelTextFeature = (
	type: string,
	definition: ObjectDocDefinition,
): void => {
	if (definition.features.text !== "pathLabel") {
		return;
	}
	if (type !== "connector") {
		throw new Error(
			`ObjectDocDefinition "${type}": features.text "pathLabel" is the connector's alone, its label being placed along the connector's routed path`,
		);
	}
	if (definition.textRegion !== undefined) {
		throw new Error(
			`ObjectDocDefinition "${type}": features.text "pathLabel" has its label placed along the routed path; declare no textRegion`,
		);
	}
};

/**
 * The one type each `features.children` value belongs to: holding objects is
 * what every walk of the tree, the structure check and the doc ops all read off
 * the declaration, and each value comes with rules of its own (a group is never
 * left empty, a flow sits only at the root) that are written for that type.
 */
const CHILDREN_FEATURE_OWNERS = {
	free: "group",
	flow: "flow",
} as const satisfies Record<
	NonNullable<ObjectDocDefinition["features"]["children"]>,
	string
>;

/**
 * Refuses a type declaring `features.children` other than the built-in it is
 * reserved for ({@link CHILDREN_FEATURE_OWNERS}): `"free"` is the group's and
 * `"flow"` the flow's. The canvas registers its UI definitions through this too,
 * so both sides refuse the same types with the same message.
 *
 * @param type - The type name the definition is registered under; named in the error
 * @param definition - The definition being registered; only `features.children` is read, and a type declaring none passes
 * @throws When the declared value belongs to another type, naming the type, the value and its owner
 */
export const checkChildrenFeature = (
	type: string,
	definition: Pick<ObjectDocDefinition, "features">,
): void => {
	const { children } = definition.features;
	if (children === undefined) {
		return;
	}
	const owner = CHILDREN_FEATURE_OWNERS[children];
	if (type !== owner) {
		throw new Error(
			`ObjectDocDefinition "${type}": features.children "${children}" is the "${owner}" type's alone`,
		);
	}
};

/**
 * Merges `presetDefinitions` and `plugins` into one type → definition map, shared
 * by `createCanvasParser` (parse-time validation) and `createDocOps` (programmatic
 * building).
 *
 * `presetDefinitions` defaults to {@link builtinObjectDocDefinitions} (every built-in
 * type). To swap out a built-in type for a plugin's own definition, pass a
 * `presetDefinitions` with that type filtered out and add the replacement via a
 * `plugins` entry; a `type` present in both `presetDefinitions` and a plugin (or
 * shared between two plugins) is rejected rather than silently last-wins, so an
 * accidental duplicate fails loudly. Merge order is `presetDefinitions` → `plugins`
 * (declared order).
 *
 * @param config - The preset / plugin sources to merge; omit for the built-in set as-is
 * @returns One definition per type, keyed by the `type` each was registered under
 * @throws When two sources claim one type, or when a definition's own declarations
 *   contradict each other or leave out one its text needs
 *   ({@link checkTextVerticalBasisFeature}, {@link checkBodyTextRegion},
 *   {@link checkLabelTextFeature}, {@link checkPathLabelTextFeature}), or when a
 *   type other than group or flow declares `features.children`
 *   ({@link checkChildrenFeature})
 */
export const resolveDocDefinitions = (
	config: DocDefinitionsConfig | undefined,
): Map<string, ObjectDocDefinition> => {
	const presetDefinitions =
		config?.presetDefinitions ?? builtinObjectDocDefinitions;
	const plugins = config?.plugins ?? [];

	const sourcedDefinitions = [
		...Object.entries(presetDefinitions).flatMap(([type, definition]) =>
			definition ? [{ type, definition, origin: "presetDefinitions" }] : [],
		),
		...plugins.flatMap((plugin) =>
			Object.entries(plugin.objects ?? {}).flatMap(([type, definition]) =>
				definition
					? [{ type, definition, origin: `plugin "${plugin.id}"` }]
					: [],
			),
		),
	];

	const resolved = new Map<string, ObjectDocDefinition>();
	const originByType = new Map<string, string>();
	const duplicateMessages: string[] = [];
	sourcedDefinitions.forEach(({ type, definition, origin }) => {
		checkTextVerticalBasisFeature(type, definition);
		checkBodyTextRegion(type, definition);
		checkLabelTextFeature(type, definition);
		checkPathLabelTextFeature(type, definition);
		checkChildrenFeature(type, definition);
		const firstOrigin = originByType.get(type);
		if (firstOrigin !== undefined) {
			duplicateMessages.push(
				`"${type}" (${origin} conflicts with ${firstOrigin})`,
			);
		} else {
			originByType.set(type, origin);
			resolved.set(type, definition);
		}
	});
	if (duplicateMessages.length > 0) {
		throw new Error(
			`duplicate object type(s) in doc definitions config: ${duplicateMessages.join(", ")}`,
		);
	}

	return resolved;
};
