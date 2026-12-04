import { isUnturnableFrame } from "@jiscribe/doc/model/objects/types/TransformFeatures";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isParentState } from "../../states/objects/base/ParentState";

/**
 * What may be done to a selection as a whole. Read through
 * {@link readAllowedSelectionTransforms}, which hands back one of a fixed set of objects, so
 * a reader may compare it by identity and memoize on it.
 */
export type AllowedSelectionTransforms = {
	/**
	 * Whether the selection may be turned (the rotation knob, a rotation gesture, a
	 * stated rotation) and flipped (a resize carrying an edge past the opposite
	 * one). One answer for both, as `features.transform` declares them together
	 * (`turnAndFlip`).
	 */
	turnAndFlip: boolean;
};

/** A selection holding nothing that refuses a turn or a flip. */
const TURN_AND_FLIP_ALLOWED: AllowedSelectionTransforms = Object.freeze({
	turnAndFlip: true,
});

/** A selection holding, at some depth, an object of a frame type never turned. */
const TURN_AND_FLIP_REFUSED: AllowedSelectionTransforms = Object.freeze({
	turnAndFlip: false,
});

/** Whether the object, or anything it holds at any depth, is of a frame type never turned (isUnturnableFrame). */
const holdsUnturnableFrame = (
	objectId: string,
	objects: Readonly<Record<string, ObjectState>>,
): boolean => {
	const object = objects[objectId];
	if (object === undefined) {
		return false;
	}
	if (object.features !== undefined && isUnturnableFrame(object.features)) {
		return true;
	}
	return (
		isParentState(object) &&
		object.childIds.some((childId) => holdsUnturnableFrame(childId, objects))
	);
};

/**
 * Whether a selection may be turned and flipped. One object of a frame type
 * without `turnAndFlip` (isUnturnableFrame: geometry `"rect"`, `"ellipse"` or
 * `"point"`, the table among them) anywhere in it — selected, or held by a
 * selected group at any depth — makes the whole selection neither turnable nor
 * flippable; it is not carried along unturned. A `"poly"` type turns by its
 * points whatever it declares, and a group by what it holds.
 *
 * Walks the selected objects' own subtrees and nothing else, so it may run per
 * pointer frame.
 *
 * @param objects - The flat object map the ids are looked up in; an id it lacks counts as holding nothing
 * @param objectIds - The selected objects; an empty list is free
 * @returns One of two shared constants, never a fresh object
 */
export const readAllowedSelectionTransforms = (
	objects: Readonly<Record<string, ObjectState>>,
	objectIds: readonly string[],
): AllowedSelectionTransforms =>
	objectIds.some((objectId) => holdsUnturnableFrame(objectId, objects))
		? TURN_AND_FLIP_REFUSED
		: TURN_AND_FLIP_ALLOWED;
