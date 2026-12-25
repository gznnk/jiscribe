import {
	BUILTIN_OBJECT_DEFINITIONS,
	type CanvasObjectType,
} from "./applyObjectDefinition";
import type { CanvasCapabilities } from "./CanvasRegistries";

/**
 * The built-in object types a canvas enables: those `objectTypes` names, in its
 * order, or every built-in it draws when it is omitted. The plugins' types come
 * after these and are not listed here.
 *
 * @param capabilities - The canvas's capability set; undefined enables every
 *   built-in it draws. A name in `objectTypes` that is none of them, those of a page
 *   document (PageOnlyObjectTypes) included, is skipped, not refused
 */
export const readEnabledBuiltinObjectTypes = (
	capabilities: CanvasCapabilities | undefined,
): CanvasObjectType[] =>
	(capabilities?.objectTypes ?? Object.keys(BUILTIN_OBJECT_DEFINITIONS)).filter(
		(type): type is CanvasObjectType =>
			Object.hasOwn(BUILTIN_OBJECT_DEFINITIONS, type),
	);
