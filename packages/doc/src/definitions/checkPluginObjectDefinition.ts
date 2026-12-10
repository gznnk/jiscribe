import type { ObjectDocDefinition } from "../plugin/ObjectDocDefinition";
import { holdsChildren } from "../rules/tree/holdsChildren";

/**
 * The field names the core keeps a parent's child objects under: `children` in
 * the doc, `childIds` in the canvas state, where holding an array under that
 * name is what makes an object a parent.
 */
const CHILD_FIELD_NAMES: readonly string[] = ["children", "childIds"];

/**
 * Refuses what a plugin's type may not declare, the built-in types alone being
 * what the canvas and the doc ops know how to handle it for: `features.children`
 * (ObjectFeatures.children); `features.curve` (ObjectFeatures.curve), a
 * plugin's poly type being validated, mapped and rounded by helpers that know
 * nothing of handles; `geometry: "none"`, a type with no box of its own
 * taking its box from the children it holds; and `children` or `childIds` among
 * its `extraKeys`, the names the core keeps child objects under. Run on every
 * plugin definition by both registration paths: resolveDocDefinitions and the
 * canvas's createCanvasRegistries. A definition handed in through
 * `presetDefinitions` is not a plugin's and is not run through this.
 *
 * @param type - The type the definition is registered under, named in the error
 * @param definition - The plugin's definition; only its `features` and `extraKeys` are read
 * @throws When the definition declares any of them
 */
export const checkPluginObjectDefinition = (
	type: string,
	definition: ObjectDocDefinition,
): void => {
	const { features } = definition;
	if (holdsChildren(features)) {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare features.children, holding child objects being open to built-in types only`,
		);
	}
	if (features.curve === true) {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare features.curve, vertices with handles being open to built-in types only`,
		);
	}
	if (features.geometry === "none") {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare geometry "none", a type with no box of its own taking it from the children only a built-in type holds`,
		);
	}
	const childFieldName = definition.extraKeys?.find((key) =>
		CHILD_FIELD_NAMES.includes(key),
	);
	if (childFieldName !== undefined) {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare "${childFieldName}" in extraKeys, the name the core keeps child objects under`,
		);
	}
};
