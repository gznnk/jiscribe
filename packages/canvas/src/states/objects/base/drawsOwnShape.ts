import type { ObjectState } from "./ObjectState";
import { isGroupState } from "../primitives/group/GroupState";

/**
 * Whether an object draws a shape of its own, rather than standing only for the
 * objects it holds: false for a type of `geometry: "none"` (the group), whose
 * extent is its children's and which is never hit itself. A parent that draws a
 * shape of its own is drawn first and its children on top of it.
 *
 * @param state - Any object state; a group is answered false by its type even
 *   when it carries no `features` (a synthetic state)
 */
export const drawsOwnShape = (state: ObjectState): boolean =>
	!isGroupState(state) && state.features?.geometry !== "none";
