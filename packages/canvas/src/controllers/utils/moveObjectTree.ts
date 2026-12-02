import type { Point } from "@jiscribe/geometry";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isParentState } from "../../states/objects/base/ParentState";
import type { ObjectBehaviorRegistry } from "../gestures/registry/ObjectBehaviorRegistry";

/**
 * Moves an object and, when it holds children (a group, a flow), all of its descendants by delta.
 *
 * Every node is translated uniformly through its registered moveByDelta (no per-shape branching),
 * and this is the single place that propagates a move down the containment tree: a flow's children
 * travel with it rather than being laid out again where it lands, so the x each one keeps within
 * the flow is kept.
 *
 * Reads always come from srcObjects (the pristine source) and writes go to dstObjects, so an
 * absolute delta is never applied twice. srcObjects and dstObjects may be the same map.
 *
 * @param id - ID of the object (or the root of the subtree) to move
 * @param srcObjects - Source objects to read from (e.g. the drag-start snapshot)
 * @param dstObjects - Target objects to write updates to (mutated)
 * @param delta - Movement delta {x, y}
 * @param objectBehavior - The canvas's object behavior registry (per-shape moveByDelta)
 */
export function moveObjectTree(
	id: string,
	srcObjects: Record<string, ObjectState>,
	dstObjects: Record<string, ObjectState>,
	delta: Point,
	objectBehavior: ObjectBehaviorRegistry,
): void {
	const src = srcObjects[id];
	if (!src) {
		return;
	}

	const moveByDeltaFn = objectBehavior.getMoveByDelta(src.type);
	if (moveByDeltaFn) {
		dstObjects[id] = moveByDeltaFn(src, delta);
	}

	if (isParentState(src)) {
		for (const childId of src.childIds) {
			moveObjectTree(childId, srcObjects, dstObjects, delta, objectBehavior);
		}
	}
}
