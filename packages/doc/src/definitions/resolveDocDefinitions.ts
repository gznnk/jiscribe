import { builtinObjectDocDefinitions } from "./builtin/builtinObjectDocDefinitions";
import { checkPluginObjectDefinition } from "./checkPluginObjectDefinition";
import {
	isCaptionText,
	isSingleBodyText,
} from "../model/objects/types/text/TextType";
import type { CanvasDocPlugin } from "../plugin/CanvasDocPlugin";
import type { ObjectDocDefinition } from "../plugin/ObjectDocDefinition";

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
 * Refuses a type declaring `features.curve` whose geometry is not `"poly"`: the
 * handles bend the segments between vertices, which no other geometry has. Run
 * by resolveDocDefinitions and by the canvas's own registration
 * (applyObjectDefinition), which does not pass through it.
 *
 * @param type - The type the definition is registered under, named in the error
 * @param definition - The definition; only `features.curve` and `features.geometry` are read
 * @throws When a type of another geometry declares `curve`
 */
export const checkCurveFeature = (
	type: string,
	definition: ObjectDocDefinition,
): void => {
	const { features } = definition;
	if (features.curve === true && features.geometry !== "poly") {
		throw new Error(
			`ObjectDocDefinition "${type}": features.curve needs geometry "poly", the handles bending the segments between vertices (declares "${features.geometry}")`,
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
 * (declared order). A built-in type declaring `features.children` (the group) cannot
 * be swapped out this way (ObjectFeatures.children).
 *
 * @param config - The preset / plugin sources to merge; omit for the built-in set as-is
 * @returns One definition per type, keyed by the `type` each was registered under
 * @throws When two sources claim one type, or when a definition's own declarations
 *   contradict each other or leave out one its text needs
 *   ({@link checkTextVerticalBasisFeature}, {@link checkCurveFeature}, {@link checkBodyTextRegion},
 *   {@link checkLabelTextFeature}, {@link checkPathLabelTextFeature}), or when a
 *   plugin's declares what only a built-in type may ({@link checkPluginObjectDefinition})
 */
export const resolveDocDefinitions = (
	config: DocDefinitionsConfig | undefined,
): Map<string, ObjectDocDefinition> => {
	const presetDefinitions =
		config?.presetDefinitions ?? builtinObjectDocDefinitions;
	const plugins = config?.plugins ?? [];

	const sourcedDefinitions = [
		...Object.entries(presetDefinitions).flatMap(([type, definition]) =>
			definition
				? [
						{
							type,
							definition,
							origin: "presetDefinitions",
							fromPlugin: false,
						},
					]
				: [],
		),
		...plugins.flatMap((plugin) =>
			Object.entries(plugin.objects ?? {}).flatMap(([type, definition]) =>
				definition
					? [
							{
								type,
								definition,
								origin: `plugin "${plugin.id}"`,
								fromPlugin: true,
							},
						]
					: [],
			),
		),
	];

	const resolved = new Map<string, ObjectDocDefinition>();
	const originByType = new Map<string, string>();
	const duplicateMessages: string[] = [];
	sourcedDefinitions.forEach(({ type, definition, origin, fromPlugin }) => {
		checkTextVerticalBasisFeature(type, definition);
		checkCurveFeature(type, definition);
		checkBodyTextRegion(type, definition);
		checkLabelTextFeature(type, definition);
		checkPathLabelTextFeature(type, definition);
		if (fromPlugin) {
			checkPluginObjectDefinition(type, definition);
		}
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
