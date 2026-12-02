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
 * array, whatever the type. A state is built by the canvas for registered types
 * only, and the mapper registry throws when a type not declaring children maps
 * to a state carrying `childIds` (ObjectMapperRegistry.register), so no other
 * state carries one; data from outside the canvas (the clipboard) is not a state
 * until it has been checked against the declarations.
 *
 * @param value - The state to test; an empty `childIds` array still counts
 */
export const isParentState = (value: unknown): value is ParentState =>
	typeof value === "object" &&
	value !== null &&
	"childIds" in value &&
	Array.isArray(value.childIds);
