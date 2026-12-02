import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { ObjectBehaviorEntry } from "../../gestures/registry/ObjectBehaviorTypes";
import { createFrameBehavior } from "../base/FrameController";

const frameBehavior = createFrameBehavior<FlowState>();

/** A flow's frame put back to the identity transform the type is held to. */
const keepUnturned = (state: FlowState): FlowState =>
	state.rotation === 0 && state.scaleX === 1 && state.scaleY === 1
		? state
		: { ...state, rotation: 0, scaleX: 1, scaleY: 1 };

/**
 * The flow's behavior: moved like any frame, and carried by a multi-selection
 * that is resized or turned to where the frame math puts it, but never turned or
 * flipped itself — the type has no transform, and the document could not keep one.
 * Its height is laid out from its children afterwards (flowPlacementSettleStep),
 * whatever the resize left in it.
 */
export const flowBehavior: ObjectBehaviorEntry<FlowState> = {
	moveByDelta: frameBehavior.moveByDelta,
	transformByGroup: (state, groupStart, groupEnd) =>
		keepUnturned(frameBehavior.transformByGroup(state, groupStart, groupEnd)),
	rotateByGroup: (state, rotationRootGroup, endGroupRotation) =>
		keepUnturned(
			frameBehavior.rotateByGroup(state, rotationRootGroup, endGroupRotation),
		),
};
