import type { Frame } from "@jiscribe/geometry";

import { rotateFrameByGroup, transformFrameByGroup } from "./FrameTransform";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import type { ObjectBehaviorEntry } from "../../gestures/registry/ObjectBehaviorTypes";

/**
 * Creates the shared behavior for Frame-based objects (rect / ellipse / svg / group,
 * and most plugin shapes, i.e. shapes with geometry: "rect"). A state of a type
 * without `turnAndFlip` is computed with as unturned and is written no turn
 * (transformFrameByGroup).
 *
 * These shapes share identical move, group-transform, and group-rotation behavior:
 * cx/cy are shifted by delta, and transform/rotation are delegated to `FrameTransform`.
 * Since only their rendering differs per shape, the controller is consolidated into this one.
 */
export const createFrameBehavior = <
	TState extends ObjectState & Frame,
>(): ObjectBehaviorEntry<TState> => ({
	moveByDelta: (state, delta) => ({
		...state,
		cx: state.cx + delta.x,
		cy: state.cy + delta.y,
	}),

	transformByGroup: (state, groupStart, groupEnd) =>
		transformFrameByGroup(
			state,
			groupStart as GroupState,
			groupEnd as GroupState,
		),

	rotateByGroup: (state, rotationRootGroup, endGroupRotation) =>
		rotateFrameByGroup(
			state,
			rotationRootGroup as GroupState,
			endGroupRotation,
		),
});
