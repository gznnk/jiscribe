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
import { isConnectorObject } from "../connector/isConnectorObject";
import { readChildren } from "../tree/readChildren";

/**
 * The axis-aligned box an object fills once turned: the box around its rotated and
 * flipped frame, where {@link getObjectBounds} gives the untransformed one. What a
 * flow stacks its children by (layoutFlows).
 *
 * A type storing no geometry of its own (`geometry: "none"`, a group) is the union of
 * what it holds, measured the same way all the way down; its own `rotation` is not
 * applied again, a child being stored in world coordinates already turned. A type
 * without `turnAndFlip` (a polygon, a flow) is its untransformed box, which is what it
 * fills.
 *
 * A shape storing no `height`, and a text, are measured: the host must have offered a
 * text measurement first (in `@jiscribe/doc-tools`, `offerNodeTextMeasurement()`), or
 * this throws.
 *
 * @param object - Any doc object, read but not modified
 * @param definitions - Type table the box declaration, `features.geometry`, `features.transform` and `features.children` are read from
 * @returns The box in world coordinates; null for a connector, a type the table does not know (an opaque object), a group holding nothing measurable, and whatever getObjectBounds finds no box for
 */
export const calcObjectRotatedBounds = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): Rect | null => {
	if (isConnectorObject(object) || !definitions.has(object.type)) {
		return null;
	}
	if (geometryOf(object, definitions) === "none") {
		return unionBounds(
			readChildren(object, definitions).flatMap((child) => {
				const childBounds = calcObjectRotatedBounds(child, definitions);
				return childBounds === null ? [] : [childBounds];
			}),
		);
	}
	const frame = calcObjectTransformedFrame(object, definitions);
	return frame === null
		? getObjectBounds(object, definitions)
		: convertBoundingBoxToRect(calcBoundingBox(frame));
};
