import type { ObjectDocValidatorRegistry } from "@jiscribe/doc";
import {
	builtinObjectDocDefinitions,
	createDocValidatorRegistry,
	PageOnlyObjectTypes,
} from "@jiscribe/doc";

import type { CanvasCapabilities } from "./CanvasRegistries";
import { readEnabledBuiltinObjectTypes } from "./readEnabledBuiltinObjectTypes";

/**
 * The doc validators for the object types one `<Canvas>` maps: the built-ins
 * it enables (readEnabledBuiltinObjectTypes), then the plugins' types. What a
 * document arriving inside the canvas (a pasted nested canvas's `doc`) is
 * checked against, the way the host's parser checks the file: a type the canvas
 * maps but this left out would pass unchecked and be mapped all the same. A
 * built-in the canvas leaves out passes as an opaque object, kept and not
 * drawn, as the canvas holds one in its own document. The types of a page document
 * are among the validators whatever the canvas enables, though it maps neither: a
 * page passing as an opaque object here would be saved into a file the parser
 * refuses, no canvas object being allowed to hold one.
 *
 * @param capabilities - The canvas's own capability set, as `createCanvasRegistries`
 *   was given it; undefined for the full built-in set with no plugin
 * @throws When two plugins claim one type, or one a type of a page document, as
 *   `createCanvasRegistries` would have thrown first for the same set
 */
export const createCanvasDocValidatorRegistry = (
	capabilities: CanvasCapabilities | undefined,
): ObjectDocValidatorRegistry => {
	const checkedBuiltinTypes: readonly string[] = [
		...readEnabledBuiltinObjectTypes(capabilities),
		...PageOnlyObjectTypes,
	];
	return createDocValidatorRegistry({
		presetDefinitions: Object.fromEntries(
			Object.entries(builtinObjectDocDefinitions).filter(([type]) =>
				checkedBuiltinTypes.includes(type),
			),
		),
		plugins: capabilities?.plugins,
	});
};
