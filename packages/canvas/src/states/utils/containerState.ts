import type { ObjectState } from "../objects/base/ObjectState";
import { isConnectorState } from "../objects/connector/ConnectorState";
import { isFlowState } from "../objects/primitives/flow/FlowState";
import type { FlowState } from "../objects/primitives/flow/FlowState";
import { isGroupState } from "../objects/primitives/group/GroupState";
import type { GroupState } from "../objects/primitives/group/GroupState";

/** A state holding other objects: a group (`features.children: "free"`) or a flow (`"flow"`). */
export type ContainerState = GroupState | FlowState;

/**
 * Whether a value is a container's state, the two built-in types holding
 * objects (createCanvasRegistries refuses any other type declaring
 * `features.children`). For a walk that goes into whatever holds objects; a
 * rule that is a group's alone (its frame, the selection folding into it) asks
 * isGroupState.
 *
 * @param value - Any value; a container is recognised by its `type` and a `childIds` array
 */
export const isContainerState = (value: unknown): value is ContainerState =>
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
 * A copy of a container holding other children, for the writers that take a
 * child out of a container, put one in or reorder them.
 *
 * @param container - The group or flow to copy; not modified
 * @param childIds - Its new children, in drawing (and, for a flow, stacking) order
 */
export const withChildIds = <TContainer extends ContainerState>(
	container: TContainer,
	childIds: string[],
): TContainer => ({ ...container, childIds });

/**
 * Whether a flow can stack the object: anything but a connector (it follows the
 * objects it joins), a flow (a flow sits at the root only) and a group turned by a
 * rotation other than 0 (a flow stacks axis-aligned boxes, and the group's turn
 * stands for its children as a whole). What the object holds is not looked at: an
 * upright group may hold a turned one. The one rule the paste, the clipboard check
 * and the command stacking objects into a flow all read.
 *
 * @param object - The object to stack, as it would be stacked: a top-level object, not one inside it
 */
export const isStackableInFlow = (object: ObjectState): boolean =>
	!isConnectorState(object) &&
	!isFlowState(object) &&
	!(isGroupState(object) && object.rotation !== 0);
