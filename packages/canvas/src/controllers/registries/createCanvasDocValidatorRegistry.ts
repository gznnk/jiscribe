import type { ObjectDocValidatorRegistry } from "@jiscribe/doc";
import {
	builtinObjectDocDefinitions,
	createDocValidatorRegistry,
} from "@jiscribe/doc";

import type { CanvasCapabilities } from "./CanvasRegistries";
import { readEnabledBuiltinObjectTypes } from "./readEnabledBuiltinObjectTypes";

/**
 * The doc validators for the object types one `<Canvas>` maps: the built-ins
 * it enables (readEnabledBuiltinObjectTypes), then the plugins' types. What a
 * document arriving inside the canvas (a pasted embedded canvas's `doc`) is
 * checked against, the way the host's parser checks the file: a type the canvas
 * maps but this left out would pass unchecked and be mapped all the same. A
 * built-in the canvas leaves out passes as an opaque object, kept and not
 * drawn, as the canvas holds one in its own document.
 *
 * @param capabilities - The canvas's own capability set, as `createCanvasRegistries`
 *   was given it; undefined for the full built-in set with no plugin
 * @throws When two plugins claim one type, as `createCanvasRegistries` would have
 *   thrown first for the same set
 */
export const createCanvasDocValidatorRegistry = (
	capabilities: CanvasCapabilities | undefined,
): ObjectDocValidatorRegistry => {
	const enabledBuiltinTypes = readEnabledBuiltinObjectTypes(capabilities);
	return createDocValidatorRegistry({
		presetDefinitions: Object.fromEntries(
			Object.entries(builtinObjectDocDefinitions).filter(([type]) =>
				enabledBuiltinTypes.includes(type),
			),
		),
		plugins: capabilities?.plugins,
	});
};
