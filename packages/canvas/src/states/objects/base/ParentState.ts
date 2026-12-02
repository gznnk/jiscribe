import type { ObjectState } from "./ObjectState";

/**
 * A state holding child objects: one of a type declaring `features.children`
 * (holdsChildren), whose doc `children` the mapper turns into `childIds`, or the
 * synthetic multi-select group. GroupState is one.
 */
export type ParentState = ObjectState & {
	/** Ids of the child objects, in drawing order (the last is drawn on top). */
	childIds: string[];
};

/**
 * Whether a state holds child objects, by its structure alone: a `childIds`
 * array, whatever the type. What is enforced: a state a type's mapper returns
 * carries `childIds` only when the type declares children
 * (ObjectMapperRegistry.register), and a pasted object only when its type does
 * (isClipboardData). The type's other hooks that return a state (behavior,
 * contentResizer, style entries, selection controls, settle steps) are trusted
 * to keep that.
 *
 * @param value - The state to test; an empty `childIds` array still counts
 */
export const isParentState = (value: unknown): value is ParentState =>
	typeof value === "object" &&
	value !== null &&
	"childIds" in value &&
	Array.isArray(value.childIds);
