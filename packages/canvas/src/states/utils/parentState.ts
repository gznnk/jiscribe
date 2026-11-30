import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";

import { readStateChildrenKind } from "./readStateChildrenKind";
import type { ObjectState } from "../objects/base/ObjectState";
import { isConnectorState } from "../objects/connector/ConnectorState";
import { isFlowState } from "../objects/primitives/flow/FlowState";
import type { FlowState } from "../objects/primitives/flow/FlowState";
import { isGroupState } from "../objects/primitives/group/GroupState";
import type { GroupState } from "../objects/primitives/group/GroupState";

/** A state holding other objects: a group (`features.children: "free"`) or a flow (`"flow"`). */
export type ParentState = GroupState | FlowState;

/**
 * Whether a value is a parent's state, one of the two built-in types holding
 * objects (createCanvasRegistries refuses any other type declaring
 * `features.children`). For a walk that goes into whatever holds objects; a
 * rule that is a group's alone (its frame, the selection folding into it) asks
 * isGroupState.
 *
 * @param value - Any value; a parent is recognised by its `features.children` and a `childIds` array, so one carrying no features is not a parent
 */
export const isParentState = (value: unknown): value is ParentState =>
	isGroupState(value) || isFlowState(value);

/**
 * The flow the object is stacked in, read through its parent.
 *
 * @param objects - The object map the parent is looked up in
 * @param object - The object asked about; undefined reads as standing in no flow
 * @returns The flow holding it directly, or undefined at the root, inside a group and for an unknown parent
 */
export const findParentFlow = (
	objects: Readonly<Record<string, ObjectState>>,
	object: ObjectState | undefined,
): FlowState | undefined => {
	if (object?.parentId === undefined) {
		return undefined;
	}
	const parent = objects[object.parentId];
	return isFlowState(parent) ? parent : undefined;
};

/**
 * The flow an object sits under, at any depth: its own parent when it is
 * stacked, the flow above the group holding it otherwise.
 *
 * @param objects - The object map the parents are looked up in
 * @param id - The object asked about; a flow is not under itself
 * @returns The flow's id, or undefined when no flow is above it
 */
export const findAncestorFlowId = (
	objects: Readonly<Record<string, ObjectState>>,
	id: string,
): string | undefined => {
	let parentId = objects[id]?.parentId;
	// Bounded by the depth of the tree, which the parser keeps acyclic.
	while (parentId !== undefined) {
		const parent: ObjectState | undefined = objects[parentId];
		if (parent === undefined) {
			return undefined;
		}
		if (isFlowState(parent)) {
			return parent.id;
		}
		parentId = parent.parentId;
	}
	return undefined;
};

/**
 * A copy of a parent holding other children, for the writers that take a child
 * out of a parent, put one in or reorder them.
 *
 * @param parent - The group or flow to copy; not modified
 * @param childIds - Its new children, in drawing (and, for a flow, stacking) order
 */
export const withChildIds = <TParent extends ParentState>(
	parent: TParent,
	childIds: string[],
): TParent => ({ ...parent, childIds });

/**
 * Whether a flow can stack the object, given how its type holds children:
 * anything but a connector (it follows the objects it joins), a flow (a flow sits
 * at the root only) and a group turned by a rotation other than 0 (a flow stacks
 * axis-aligned boxes, and the group's turn stands for its children as a whole).
 * What the object holds is not looked at: an upright group may hold a turned one.
 *
 * @param object - The object to stack, as it would be stacked: a top-level object, not one inside it; its `rotation` is read only when `childrenKind` is "free"
 * @param childrenKind - How the object's type holds children: "free" for a group, "flow" for a flow, undefined for a leaf. isStackableInFlow passes the stamped `features`; an untrusted record passes what the canvas's registry says of its type
 */
export const isStackableInFlowAs = (
	object: ObjectState,
	childrenKind: ObjectFeatures["children"],
): boolean =>
	!isConnectorState(object) &&
	childrenKind !== "flow" &&
	!(
		childrenKind === "free" && (object as { rotation?: unknown }).rotation !== 0
	);

/**
 * Whether a flow can stack the object (isStackableInFlowAs), its children kind
 * read off the `features` stamped on it.
 *
 * @param object - The object to stack, as it would be stacked: a top-level object, not one inside it
 */
export const isStackableInFlow = (object: ObjectState): boolean =>
	isStackableInFlowAs(object, readStateChildrenKind(object));
