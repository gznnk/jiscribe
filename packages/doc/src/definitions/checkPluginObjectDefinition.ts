import { isPointsGeometry } from "../model/objects/types/GeometryType";
import type { ObjectDocDefinition } from "../plugin/ObjectDocDefinition";
import { holdsChildren } from "../rules/tree/holdsChildren";
import { holdsNestedDoc } from "../rules/tree/holdsNestedDoc";

/**
 * The field names the core keeps what an object holds under: `children` in the
 * doc and `childIds` in the canvas state for a parent's child objects, where
 * holding an array under that name is what makes an object a parent, and `doc`
 * for a nested canvas's document (ObjectFeatures.nestedDoc).
 */
const CORE_HELD_FIELD_NAMES: readonly string[] = [
	"children",
	"childIds",
	"doc",
];

/**
 * Refuses what a plugin's type may not declare, the built-in types alone being
 * what the canvas and the doc ops know how to handle it for: `features.children`
 * (ObjectFeatures.children); `features.nestedDoc` (ObjectFeatures.nestedDoc);
 * `geometry: "poly"` or `"route"`, a type held as
 * `points` being mapped and validated by helpers the canvas keeps to itself;
 * `geometry: "none"`, a type with no box of its own
 * taking its box from the children it holds; `text: "paragraph"`, a text whose
 * look the `kind` of the built-in paragraph decides; and `children`, `childIds` or
 * `doc` among its `extraKeys`, the names the core keeps what an object holds under. Run on every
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
	if (holdsNestedDoc(features)) {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare features.nestedDoc, holding a nested document being open to built-in types only`,
		);
	}
	if (isPointsGeometry(features.geometry)) {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare geometry "${features.geometry}", a type held as points being mapped and validated by helpers only a built-in type has`,
		);
	}
	if (features.geometry === "none") {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare geometry "none", a type with no box of its own taking it from the children only a built-in type holds`,
		);
	}
	if (features.text === "paragraph") {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare features.text "paragraph", the look of such a text being decided by the kind of the built-in paragraph`,
		);
	}
	const coreHeldFieldName = definition.extraKeys?.find((key) =>
		CORE_HELD_FIELD_NAMES.includes(key),
	);
	if (coreHeldFieldName !== undefined) {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare "${coreHeldFieldName}" in extraKeys, ${coreHeldFieldName === "doc" ? "the name the core keeps a nested document under" : "the name the core keeps child objects under"}`,
		);
	}
};
