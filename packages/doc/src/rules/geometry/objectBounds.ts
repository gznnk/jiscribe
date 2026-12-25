import {
	calcFrameCenterFromTopCenter,
	calcPolyBoundingBox,
	collectPolyBoundsPoints,
	convertBoundingBoxToRect,
	type Rect,
	unionBoundingBoxes,
} from "@jiscribe/geometry";

import { isClosedPoly } from "./isClosedPoly";
import { isOwnTopEdgeMovedOffBoxTop } from "./isOwnTopEdgeMovedOffBoxTop";
import { readCachedDerivedHeight } from "./readCachedDerivedHeight";
import { readDocTransform } from "./readDocTransform";
import { geometryOf, readNumber, readPoints } from "./readGeometryFields";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { readTransformFeatures } from "../../model/objects/types/TransformFeatures";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { isConnectorObject } from "../connector/isConnectorObject";
import { readChildren } from "../tree/readChildren";

/**
 * Height of a rect-geometry object: the one the document states, or — for an
 * object that states none, which is how the format spells "size this from the
 * text" (`supportsAutoHeight`) — the one its text needs
 * ({@link readCachedDerivedHeight}).
 *
 * An unknown type, or one whose height is not the text's to decide, reads as 0,
 * which is what a missing number read as before auto height existed.
 */
export const readObjectHeight = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): number => {
	if (object.height !== undefined) {
		return readNumber(object.height);
	}
	const definition = definitions.get(object.type);
	return definition === undefined
		? 0
		: (readCachedDerivedHeight(object, definition) ?? 0);
};

/** Smallest box containing all of `boxes`, or null when there are none. */
export const unionBounds = (boxes: readonly Rect[]): Rect | null => {
	const union = unionBoundingBoxes(
		boxes.map(({ x, y, width, height }) => ({
			left: x,
			top: y,
			right: x + width,
			bottom: y + height,
		})),
	);
	return union === null ? null : convertBoundingBoxToRect(union);
};

/**
 * Whether the stored `x` / `y` of `object` anchor its own top edge rather than
 * the top-left of its box ({@link getObjectBounds} states the rule): a rect
 * storing no `height`, of a type measured by its geometry and declaring
 * `turnAndFlip` (ObjectFeatures.transform), that is turned by other than whole turns or flipped
 * vertically. Every other doc, an unturned one storing no height included,
 * reads the pair as its box's top-left, which is where the rule puts it there.
 *
 * @param object - Any doc object
 * @param definitions - Type table the box declaration, `features.geometry` and `features.transform` are read from
 */
export const isAnchoredByTopEdge = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean => {
	if (object.height !== undefined) {
		return false;
	}
	const definition = definitions.get(object.type);
	if (
		definition === undefined ||
		definition.bounds !== undefined ||
		definition.features.geometry !== "rect" ||
		!readTransformFeatures(definition.features).turnAndFlip
	) {
		return false;
	}
	return isOwnTopEdgeMovedOffBoxTop(readDocTransform(object));
};

/**
 * The box a type's geometry settles on its own, from the fields the doc stores.
 * What a type declaring no `bounds` is measured by; a `geometry: "point"` doc
 * stores no size, so there is nothing here to measure one from.
 */
const calcDefaultObjectBounds = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): Rect | null => {
	switch (geometryOf(object, definitions)) {
		case "rect": {
			const x = readNumber(object.x);
			const y = readNumber(object.y);
			const width = readNumber(object.width);
			const height = readObjectHeight(object, definitions);
			if (!isAnchoredByTopEdge(object, definitions)) {
				return { x, y, width, height };
			}
			const center = calcFrameCenterFromTopCenter(
				{ x: x + width / 2, y },
				{ width, height },
				readDocTransform(object),
			);
			return {
				x: center.x - width / 2,
				y: center.y - height / 2,
				width,
				height,
			};
		}
		case "ellipse": {
			const radiusX = readNumber(object.rx);
			const radiusY = readNumber(object.ry);
			return {
				x: readNumber(object.cx) - radiusX,
				y: readNumber(object.cy) - radiusY,
				width: radiusX * 2,
				height: radiusY * 2,
			};
		}
		case "poly":
		case "route": {
			// A poly curve bulging past its vertices is inside the box
			// (collectPolyBoundsPoints). A route is measured by its waypoints alone,
			// whatever else they hold.
			const features = definitions.get(object.type)?.features;
			const points = readPoints(object.points);
			const box = calcPolyBoundingBox(
				features?.geometry === "poly"
					? collectPolyBoundsPoints(points, isClosedPoly(features))
					: points,
			);
			return box === null
				? null
				: {
						x: box.left,
						y: box.top,
						width: box.right - box.left,
						height: box.bottom - box.top,
					};
		}
		case "point":
			return null;
		case "none":
			return unionBounds(
				readChildren(object, definitions).flatMap((child) => {
					const childBounds = getObjectBounds(child, definitions);
					return childBounds === null ? [] : [childBounds];
				}),
			);
		default:
			return null;
	}
};

/**
 * Axis-aligned bounding box of an object in world coordinates, in the same top-left
 * form `addObject` takes. Rotation is ignored: the doc's `rotation` turns the shape
 * around its own centre, and this is the box before it turns. The box it occupies
 * as drawn is `getObjectOccupiedBounds`, which names the ops working on each.
 *
 * A type declaring a box of its own (`ObjectDocDefinition.bounds`) is measured by
 * that declaration; every other type is measured from the fields its geometry
 * stores. A shape that states no `height` is measured at the height its text needs
 * ({@link readObjectHeight}), so it is placed, aligned and distributed by the box it is
 * actually drawn at rather than by a flat one.
 *
 * Where a rect's stored `x` / `y` sit depends on whether it stores a `height`. One
 * that does stores its box's top-left before the turn. One that does not stores its
 * own top edge, the side its first line of text is on: the frame's `topCenter` key
 * point, rotation and flips applied (calcFrameKeyPoint), is `(x + width / 2, y)`. Its
 * centre is that point moved half the derived height along its own downward axis, so
 * a height its text changes moves its own bottom edge alone, whatever its turn.
 * Unturned and not flipped vertically, the two readings give the same box
 * ({@link isAnchoredByTopEdge} names the docs they differ on). The canvas holds the
 * same rule: its mapper writes the pair and its content resizer keeps the key point.
 *
 * @param object - Any doc object; a group is measured from its children, which is where
 *   its frame comes from (see GroupDoc)
 * @param definitions - Type table the box declaration, `features.geometry` and a
 *   stated-no-height shape's `textRegion` are read from
 * @returns The box, or null for a connector, an empty group, a page or a paragraph, a
 *   type this instance does not know, and a `geometry: "point"` type declaring no box
 */
export const getObjectBounds = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): Rect | null => {
	if (isConnectorObject(object)) {
		return null;
	}
	const declaredBounds = definitions.get(object.type)?.bounds;
	return declaredBounds === undefined
		? calcDefaultObjectBounds(object, definitions)
		: declaredBounds(object);
};
