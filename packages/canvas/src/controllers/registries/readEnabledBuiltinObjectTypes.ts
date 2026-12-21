import type { ObjectType } from "@jiscribe/doc";

import { BUILTIN_OBJECT_DEFINITIONS } from "./applyObjectDefinition";
import type { CanvasCapabilities } from "./CanvasRegistries";

/**
 * The built-in object types a canvas enables: those `objectTypes` names, in its
 * order, or every built-in when it is omitted. The plugins' types come after
 * these and are not listed here.
 *
 * @param capabilities - The canvas's capability set; undefined enables every
 *   built-in. A name in `objectTypes` that is no built-in is skipped, not refused
 */
export const readEnabledBuiltinObjectTypes = (
	capabilities: CanvasCapabilities | undefined,
): ObjectType[] =>
	(capabilities?.objectTypes ?? Object.keys(BUILTIN_OBJECT_DEFINITIONS)).filter(
		(type) => Object.hasOwn(BUILTIN_OBJECT_DEFINITIONS, type),
	);
