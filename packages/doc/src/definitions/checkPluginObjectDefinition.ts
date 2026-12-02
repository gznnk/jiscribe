import type { ObjectDocDefinition } from "../plugin/ObjectDocDefinition";
import { holdsChildren } from "../rules/tree/holdsChildren";

/**
 * Refuses what a plugin's type may not declare, the built-in types alone being
 * what the canvas and the doc ops know how to handle it for: `features.children`
 * (ObjectFeatures.children), and `geometry: "none"`, a type with no box of its own
 * taking its box from the children it holds. Run on every plugin definition by
 * both registration paths: resolveDocDefinitions and the canvas's
 * createCanvasRegistries. A definition handed in through `presetDefinitions` is
 * not a plugin's and is not run through this.
 *
 * @param type - The type the definition is registered under, named in the error
 * @param definition - The plugin's definition; only its `features` are read
 * @throws When the definition declares either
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
	if (features.geometry === "none") {
		throw new Error(
			`ObjectDocDefinition "${type}": a plugin's type cannot declare geometry "none", a type with no box of its own taking it from the children only a built-in type holds`,
		);
	}
};
