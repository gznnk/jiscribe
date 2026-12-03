import { readTransformMode } from "@jiscribe/doc/model/objects/types/TransformMode";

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
	 * one). One answer for both, as `features.transform` declares them together.
	 */
	turnAndFlip: boolean;
};

/** A selection holding nothing that refuses a turn or a flip. */
const EVERY_TRANSFORM_ALLOWED: AllowedSelectionTransforms = Object.freeze({
	turnAndFlip: true,
});

/** A selection holding, at some depth, an object of a type never turned. */
const TURN_AND_FLIP_REFUSED: AllowedSelectionTransforms = Object.freeze({
	turnAndFlip: false,
});

/** Whether the object, or anything it holds at any depth, is of a type never turned. */
const holdsIdentityObject = (
	objectId: string,
	objects: Readonly<Record<string, ObjectState>>,
): boolean => {
	const object = objects[objectId];
	if (object === undefined) {
		return false;
	}
	if (
		object.features !== undefined &&
		readTransformMode(object.features) === "identity"
	) {
		return true;
	}
	return (
		isParentState(object) &&
		object.childIds.some((childId) => holdsIdentityObject(childId, objects))
	);
};

/**
 * Whether a selection may be turned and flipped. One object of a type never
 * turned (`transform: "identity"`, the table) anywhere in it — selected, or held
 * by a selected group at any depth — makes the whole selection neither turnable
 * nor flippable; it is not carried along unturned.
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
	objectIds.some((objectId) => holdsIdentityObject(objectId, objects))
		? TURN_AND_FLIP_REFUSED
		: EVERY_TRANSFORM_ALLOWED;
