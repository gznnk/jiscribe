import { isParentState } from "../../states/objects/base/ParentState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";

/**
 * Whether a flow may sit where it does and what a flow holds is of a type a flow
 * can stack, from `id` down: a flow only at the root, and nothing whose body is
 * source drawn (`features.text: "source"`) under a flow.
 *
 * @param objects - Objects by id, an acyclic forest walked through `childIds`; not yet known to be valid states
 * @param id - The object the walk starts from
 * @param isAtRoot - Whether `id` sits at the root, the one place a flow may be
 * @param isInFlow - Whether a flow holds `id` already, or is about to
 * @param objectMapper - The canvas's own registry, read for each type's declared `features`, never for the `features` an object carries
 */
export function isSubtreePlaceable(
	objects: Readonly<Record<string, unknown>>,
	id: string,
	isAtRoot: boolean,
	isInFlow: boolean,
	objectMapper: ObjectMapperRegistry,
): boolean {
	const obj = objects[id];
	const isFlow = isFlowState(obj);
	if (isFlow && !isAtRoot) {
		return false;
	}
	const { type } = obj as Record<string, unknown>;
	if (isInFlow && objectMapper.getFeatures(type as string)?.text === "source") {
		return false;
	}
	return (
		!isParentState(obj) ||
		obj.childIds.every((childId) =>
			isSubtreePlaceable(
				objects,
				childId,
				false,
				isInFlow || isFlow,
				objectMapper,
			),
		)
	);
}

/**
 * Whether a payload's object, with what it holds, may be stacked in a flow: it is
 * not a flow, and nothing in it is of a type whose body is source drawn
 * (`features.text: "source"`), the same rule the guard holds a flow's subtree in
 * the payload to. A connector is not asked about, never being a flow's child.
 *
 * @param objects - The payload's objects, an acyclic forest as isClipboardData accepts
 * @param id - The object asked about, usually one of the payload's `rootIds`; its subtree is walked through `childIds`
 * @param objectMapper - The canvas's own registry, read for each type's declared `features`, never for the `features` a payload object carries
 */
export const isPlaceableInFlow = (
	objects: Readonly<Record<string, unknown>>,
	id: string,
	objectMapper: ObjectMapperRegistry,
): boolean => isSubtreePlaceable(objects, id, false, true, objectMapper);
