import {
	calcBoundingBox,
	convertBoundingBoxToRect,
	type Rect,
} from "@jiscribe/geometry";

import { calcObjectTransformedFrame } from "./calcObjectTransformedFrame";
import { getObjectBounds, unionBounds } from "./objectBounds";
import { readDocTransform } from "./readDocTransform";
import { geometryOf } from "./readGeometryFields";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { readTransformFeatures } from "../../model/objects/types/TransformFeatures";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { readChildren } from "../tree/readChildren";

/**
 * Whether `object` is drawn turned off the world axes, so {@link getObjectOccupiedBounds}
 * measures it by its turned frame rather than by {@link getObjectBounds}: a type declaring
 * `turnAndFlip` (ObjectFeatures.transform) whose `rotation` is not a multiple of 180°. A group never is,
 * its own turn being left out of the box it occupies.
 *
 * @param object - Any doc object
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 */
export const isTurnedOffAxis = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean => {
	const features = definitions.get(object.type)?.features;
	return (
		geometryOf(object, definitions) !== "none" &&
		features !== undefined &&
		readTransformFeatures(features).turnAndFlip &&
		readDocTransform(object).rotation % 180 !== 0
	);
};

/**
 * Axis-aligned box an object occupies as drawn, in world coordinates and the
 * top-left form of {@link getObjectBounds}: the box around its frame turned and
 * flipped by its own transform, which is what the canvas measures it by when it
 * aligns or distributes. It is the frame's box and not the outline's, so a turned
 * ellipse or diamond reads larger than its outline. It is the box the ops report
 * an object's place by, the one setPositions, align and distribute place it
 * by, and the one whose top-left a resize keeps (a group's also being the size it
 * takes); a shape's resize, layout, routing and the transformed frame start from
 * {@link getObjectBounds}. An object whose `rotation` is absent or a multiple of 180°, flipped or not,
 * gets the box {@link getObjectBounds} gives, exactly.
 *
 * A group is the union of its children's occupied boxes, its own `rotation` and
 * flips left out as the canvas leaves them out; a connector among them adds
 * nothing, since it follows the shapes it joins. A type without `turnAndFlip`
 * (every poly and route type, and a frame type such as the table) carries no turn
 * and is measured by {@link getObjectBounds}.
 *
 * @param object - Any doc object
 * @param definitions - Type table the box declaration, `features.geometry`,
 *   `features.transform` and the children are read from
 * @returns The box, or null wherever {@link getObjectBounds} has none (a connector,
 *   a type this instance does not know, a `geometry: "point"` type declaring no box)
 *   and for a group none of whose descendants has one
 */
export const getObjectOccupiedBounds = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): Rect | null => {
	if (geometryOf(object, definitions) === "none") {
		return unionBounds(
			readChildren(object, definitions).flatMap((child) => {
				const childBounds = getObjectOccupiedBounds(child, definitions);
				return childBounds === null ? [] : [childBounds];
			}),
		);
	}
	// Returned as read rather than round-tripped through a centred frame, which
	// would put a float tail on stored values ((x + w / 2) - w / 2).
	if (!isTurnedOffAxis(object, definitions)) {
		return getObjectBounds(object, definitions);
	}
	// Null only where getObjectBounds finds no box either.
	const frame = calcObjectTransformedFrame(object, definitions);
	return frame === null
		? getObjectBounds(object, definitions)
		: convertBoundingBoxToRect(calcBoundingBox(frame));
};
