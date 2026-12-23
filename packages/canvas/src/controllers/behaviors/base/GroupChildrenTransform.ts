import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import type { ObjectBehaviorRegistry } from "../../gestures/registry/ObjectBehaviorRegistry";

/**
 * Walks a group's descendants, a child before its own children, and writes what
 * `changeChild` gives for each into `changedObjects`. Every level writes into
 * that one record, so that no object is copied on the way up.
 */
const collectChangedDescendants = (
	targetGroup: GroupState,
	allObjects: Record<string, ObjectState>,
	changeChild: (child: ObjectState) => ObjectState | undefined,
	changedObjects: Record<string, ObjectState>,
): void => {
	for (const childId of targetGroup.childIds) {
		const child = allObjects[childId];
		if (!child) {
			continue;
		}

		const changedChild = changeChild(child);
		if (changedChild !== undefined) {
			changedObjects[childId] = changedChild;
		}

		if (child.type === "group") {
			collectChangedDescendants(
				child as GroupState,
				allObjects,
				changeChild,
				changedObjects,
			);
		}
	}
};

/**
 * Recursively transforms a group's children.
 * Calls each shape's transformByGroup via the registry.
 *
 * @param rootGroupStart - Root group state before the transform
 * @param rootGroupEnd - Root group state after the transform
 * @param targetGroup - The group to transform (root or a nested group)
 * @param allObjects - State of all objects
 * @param objectBehavior - The canvas's object behavior registry (per-shape transformByGroup)
 * @returns The transformed objects
 */
export function transformChildren(
	rootGroupStart: GroupState,
	rootGroupEnd: GroupState,
	targetGroup: GroupState,
	allObjects: Record<string, ObjectState>,
	objectBehavior: ObjectBehaviorRegistry,
): Record<string, ObjectState> {
	const transformed = {} as Record<string, ObjectState>;
	collectChangedDescendants(
		targetGroup,
		allObjects,
		(child) =>
			objectBehavior.getTransformByGroup(child.type)?.(
				child,
				rootGroupStart,
				rootGroupEnd,
			),
		transformed,
	);
	return transformed;
}

/**
 * Recursively rotates a group's children.
 * Calls each shape's rotateByGroup via the registry.
 *
 * @param rotationRootGroup - The group state used as the rotation reference
 * @param endGroupRotation - The group's rotation angle at the end
 * @param targetGroup - The group to rotate (root or a nested group)
 * @param allObjects - State of all objects
 * @param objectBehavior - The canvas's object behavior registry (per-shape rotateByGroup)
 * @returns The rotated objects
 */
export function rotateChildren(
	rotationRootGroup: GroupState,
	endGroupRotation: number,
	targetGroup: GroupState,
	allObjects: Record<string, ObjectState>,
	objectBehavior: ObjectBehaviorRegistry,
): Record<string, ObjectState> {
	const rotated = {} as Record<string, ObjectState>;
	collectChangedDescendants(
		targetGroup,
		allObjects,
		(child) =>
			objectBehavior.getRotateByGroup(child.type)?.(
				child,
				rotationRootGroup,
				endGroupRotation,
			),
		rotated,
	);
	return rotated;
}
