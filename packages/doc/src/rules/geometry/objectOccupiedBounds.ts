import {
	calcBoundingBox,
	convertBoundingBoxToRect,
	type Rect,
} from "@jiscribe/geometry";

import { calcObjectTransformedFrame } from "./calcObjectTransformedFrame";
import { getObjectBounds, unionBounds } from "./objectBounds";
import { geometryOf } from "./readGeometryFields";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { readChildren } from "../tree/readChildren";

/**
 * Axis-aligned box an object occupies as drawn, in world coordinates and the
 * top-left form of {@link getObjectBounds}: its box turned and flipped by its own
 * transform, which is what the canvas measures it by when it aligns or distributes.
 * For an unturned object it is the box {@link getObjectBounds} gives.
 *
 * A group is the union of its children's occupied boxes, its own `rotation` and
 * flips left out as the canvas leaves them out; a connector among them adds
 * nothing, since it follows the shapes it joins. A type without
 * `features.transform` (every poly and route type) carries no turn and is measured
 * by {@link getObjectBounds}. That includes a rect or ellipse type declaring no
 * transform, which the canvas cannot measure at all; no shipped type is one.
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
	const frame = calcObjectTransformedFrame(object, definitions);
	return frame === null
		? getObjectBounds(object, definitions)
		: convertBoundingBoxToRect(calcBoundingBox(frame));
};
