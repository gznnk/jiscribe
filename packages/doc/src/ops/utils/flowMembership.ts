import {
	isInFlow,
	type ObjectLocation,
	type ObjectRecord,
	readChildrenKind,
	rejectIds,
} from "./objectAccess";
import type { DocDefinitions } from "./objectGeometry";

/**
 * Why a flow's child cannot be put somewhere of the caller's choosing: the flow places
 * it, so where it sits is changed through the flow ops. Like every flow refusal it says
 * what to do rather than which op does it: an AI reads it through tools named
 * otherwise.
 */
export const FLOW_PLACES_CHILD_REASON =
	"is stacked in a flow, which decides where it sits: move it to another place in that flow, or take it out of the flow first";

/** Whether the object is a flow (`features.children: "flow"`). */
export const isFlowObject = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean => readChildrenKind(object, definitions) === "flow";

/**
 * Whether the object is a group with a turn of its own, which a flow does not stack:
 * the stack is measured on axis-aligned boxes, and the group's rotation stands for its
 * children as a whole.
 */
export const isRotatedGroup = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean =>
	readChildrenKind(object, definitions) === "free" &&
	typeof object.rotation === "number" &&
	object.rotation !== 0;

/**
 * Refuse every location sitting directly in a flow, with one message naming them all.
 *
 * @param locations - What the op was asked to act on
 * @param reason - What the message says after the ids, {@link FLOW_PLACES_CHILD_REASON} unless the op has its own
 */
export const rejectFlowChildren = (
	locations: readonly ObjectLocation[],
	definitions: DocDefinitions,
	reason: string = FLOW_PLACES_CHILD_REASON,
): void =>
	rejectIds(
		locations
			.filter((location) => isInFlow(location, definitions))
			.map(({ object }) => object.id),
		reason,
	);

/** Refuse every flow among the locations, with one message naming them all. */
export const rejectFlows = (
	locations: readonly ObjectLocation[],
	definitions: DocDefinitions,
	reason: string,
): void =>
	rejectIds(
		locations
			.filter(({ object }) => isFlowObject(object, definitions))
			.map(({ object }) => object.id),
		reason,
	);
