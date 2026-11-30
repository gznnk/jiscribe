import {
	calcBoundingBox,
	convertBoundingBoxToRect,
	type Rect,
} from "@jiscribe/geometry";

import { calcObjectTransformedFrame } from "./calcObjectTransformedFrame";
import { getObjectBounds, unionBounds } from "./objectBounds";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { isConnectorObject } from "../connector/isConnectorObject";
import { isGroupObject } from "../tree/isGroupObject";
import { readChildren } from "../tree/readChildren";

/**
 * The axis-aligned box an object fills once turned: the box around its rotated and
 * flipped frame, where {@link getObjectBounds} gives the untransformed one. What a
 * flow stacks its children by (settleFlows), and the box the canvas measures from
 * a state's frame with the same `calcBoundingBox`, so both sides agree on it.
 *
 * A group (`features.children` `"free"`) is the union of what it holds,
 * measured the same way all the way down; its own `rotation` is not applied again,
 * a child being stored in world coordinates already turned. A type with no
 * transform (a polygon, a flow) is its untransformed box, which is what it fills.
 *
 * A shape storing no `height` is measured at the height its text needs, which is
 * measured: the host must have offered a text measurement first (in
 * `@jiscribe/doc-tools`, `offerNodeTextMeasurement()`), or this throws.
 *
 * @param object - Any doc object, read but not modified
 * @param definitions - Type table the box declaration, `features.geometry`, `features.transform` and `features.children` are read from
 * @returns The box in world coordinates; null for a connector, a type the table does not know (an opaque object), a group holding nothing measurable, and whatever getObjectBounds finds no box for
 */
export const calcObjectRotatedBounds = (
	object: ObjectDoc,
	definitions: DocDefinitions,
): Rect | null => {
	const record = object as ObjectRecord;
	if (isConnectorObject(record)) {
		return null;
	}
	const definition = definitions.get(object.type);
	if (definition === undefined) {
		return null;
	}
	if (isGroupObject(object, definitions)) {
		return unionBounds(
			readChildren(object, definitions).flatMap((child) => {
				const childBounds = calcObjectRotatedBounds(child, definitions);
				return childBounds === null ? [] : [childBounds];
			}),
		);
	}
	const frame = calcObjectTransformedFrame(record, definitions);
	return frame === null
		? getObjectBounds(record, definitions)
		: convertBoundingBoxToRect(calcBoundingBox(frame));
};
