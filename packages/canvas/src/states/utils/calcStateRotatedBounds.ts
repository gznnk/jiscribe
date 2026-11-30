import { isPoly } from "@jiscribe/doc/model/objects/types/Poly";
import {
	calcBoundingBox,
	calcPolyBoundingBox,
	convertBoundingBoxToRect,
	isTransformedFrame,
	unionBoundingBoxes,
} from "@jiscribe/geometry";
import type { BoundingBox, Rect } from "@jiscribe/geometry";

import type { ObjectState } from "../objects/base/ObjectState";
import { isConnectorState } from "../objects/connector/ConnectorState";
import { isGroupState } from "../objects/primitives/group/GroupState";

const calcStateRotatedBox = (
	object: ObjectState,
	objects: Readonly<Record<string, ObjectState>>,
	readsGroupFrames: boolean,
): BoundingBox | null => {
	if (isConnectorState(object)) {
		return null;
	}
	// An upright group's cached frame is the box around its children's corners,
	// which is this union already, read without walking them. The frame waits for
	// the end of a drag inside the group (updateAffectedGroupBounds); until then
	// settleFlowState stacks such a group by the box readDraggedGroupBoxes measures.
	if (readsGroupFrames && isGroupState(object) && object.rotation === 0) {
		return calcBoundingBox(object);
	}
	if (isGroupState(object)) {
		return unionBoundingBoxes(
			object.childIds.map((childId) => {
				const child = objects[childId];
				return child === undefined
					? null
					: calcStateRotatedBox(child, objects, readsGroupFrames);
			}),
		);
	}
	if (isTransformedFrame(object)) {
		return calcBoundingBox(object);
	}
	return isPoly(object) ? calcPolyBoundingBox(object.points) : null;
};

/**
 * The axis-aligned box an object fills once turned — the box a flow stacks it by —
 * measured from its state: the doc layer's `calcObjectRotatedBounds` read off the
 * frame the canvas holds, so the canvas and the doc ops stack a column the same way.
 *
 * A group is the union of what it holds, measured the same way all the way down,
 * its own rotation not applied again (its children hold their turn already). An
 * upright group is read off its cached frame, which is that union for as long as
 * the frame is settled. A drag inside a group leaves the frame for its end; the box
 * to stack such a group by meanwhile is calcStateRotatedLeafBounds' (readDraggedGroupBoxes).
 *
 * @param object - Any object state, read but not modified
 * @param objects - The object map a group's children are looked up in
 * @returns The box in world coordinates; null for a connector, a group holding nothing measurable and a state carrying no frame or points
 */
export const calcStateRotatedBounds = (
	object: ObjectState,
	objects: Readonly<Record<string, ObjectState>>,
): Rect | null => {
	const box = calcStateRotatedBox(object, objects, true);
	return box === null ? null : convertBoundingBoxToRect(box);
};

/**
 * {@link calcStateRotatedBounds} measured from the shapes alone, a group at any depth
 * being the union of what it holds rather than its cached frame: the box a group
 * fills while a drag inside it has moved its shapes and left its frame for the end
 * of the drag.
 *
 * @param object - Any object state, read but not modified
 * @param objects - The object map a group's children are looked up in
 * @returns The box in world coordinates; null for a connector, a group holding nothing measurable and a state carrying no frame or points
 */
export const calcStateRotatedLeafBounds = (
	object: ObjectState,
	objects: Readonly<Record<string, ObjectState>>,
): Rect | null => {
	const box = calcStateRotatedBox(object, objects, false);
	return box === null ? null : convertBoundingBoxToRect(box);
};
