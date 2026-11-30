import {
	calcAffineTransformedPoint,
	calcBoundingBox,
	convertBoundingBoxToRect,
	degreesToRadians,
	type Dimensions,
	type Point,
	type Rect,
} from "@jiscribe/geometry";

import { applyRotation } from "./transformFields";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { isConnectorObject } from "../../rules/connector/isConnectorObject";
import {
	getObjectBounds,
	readObjectHeight,
} from "../../rules/geometry/objectBounds";
import { calcPointDocDrawnTopLeft } from "../../rules/geometry/pointDocDrawnTopLeft";
import { readDocTransform } from "../../rules/geometry/readDocTransform";
import {
	geometryOf,
	readNumber,
	readPoints,
} from "../../rules/geometry/readGeometryFields";
import {
	roundDocCoordinate,
	roundDocPoints,
} from "../../rules/rounding/roundDocNumbers";
import { readChildren } from "../../rules/tree/readChildren";
import { DocOperationError } from "../errors";

/**
 * The box a rect in a shape's local coordinates (its centre the origin) fills in the
 * world, turned and flipped with the shape; an untransformed shape only moves it.
 *
 * @param centre - The shape's centre in world coordinates
 * @param object - The shape, whose `rotation`, `flipX` and `flipY` are read; a field left out counts as no turn
 */
export const calcWorldBoundsOfLocalRect = (
	localRect: Rect,
	centre: Point,
	object: ObjectRecord,
): Rect => {
	const { rotation, scaleX, scaleY } = readDocTransform(object);
	const rectCentre = calcAffineTransformedPoint(
		localRect.x + localRect.width / 2,
		localRect.y + localRect.height / 2,
		scaleX,
		scaleY,
		degreesToRadians(rotation),
		centre.x,
		centre.y,
	);
	return convertBoundingBoxToRect(
		calcBoundingBox({
			cx: rectCentre.x,
			cy: rectCentre.y,
			width: localRect.width,
			height: localRect.height,
			rotation,
			scaleX,
			scaleY,
		}),
	);
};

/** Why {@link getObjectBounds} found no box for `object`, as requireObjectBounds reports it. */
const describeMissingBounds = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): string => {
	if (isConnectorObject(object)) {
		return `${object.id} is a connector: it follows the objects it joins, so move or resize those instead`;
	}
	if (definitions.has(object.type)) {
		return `${object.id} ("${object.type}") has no position that can be changed`;
	}
	return `${object.id} is "${object.type}", a type this build does not know: it is kept as it is, so it cannot be moved or resized — only restacked, grouped or deleted`;
};

/**
 * {@link getObjectBounds} that fails instead of returning null.
 *
 * @param object - Object to measure
 * @param definitions - Type table `features.geometry` is read from
 * @returns The bounding box
 * @throws {@link DocOperationError} for a connector, an empty group, or an unknown type
 */
export const requireObjectBounds = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): Rect => {
	const bounds = getObjectBounds(object, definitions);
	if (bounds === null) {
		throw new DocOperationError(describeMissingBounds(object, definitions));
	}
	return bounds;
};

/**
 * Refuses an object whose size is not the document's to set: a `geometry: "point"`
 * shape, whose box is measured from its own content every time it is read, so there
 * is no extent for a resize to write. A block text (isBlockLayoutText) never reaches
 * here: the resize rewrites the width it wraps in instead. Every other geometry keeps
 * its box in fields a resize rewrites.
 *
 * Separate from {@link requireObjectBounds} because such a shape does have a box:
 * it reports one, aligns and distributes by it, and is moved by it. Only stating a
 * size for it is refused, which is why the check sits with the op that states one
 * rather than with the measurement — and why a group scale, which states a layout
 * rather than any one shape's size, goes through and moves such a shape
 * ({@link scaleObject}).
 *
 * @param object - Object a resize is about to be planned for
 * @param definitions - Type table `features.geometry` is read from
 * @throws {@link DocOperationError} for a point-geometry object, pointing at the fields its content is laid out in instead
 */
export const requireResizableObject = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): void => {
	if (geometryOf(object, definitions) !== "point") {
		return;
	}
	throw new DocOperationError(
		`${object.id} ("${object.type}") has no size of its own to set: its box is measured from its content, so change the fields that content is laid out in — a text's textLayout, say — rather than the box`,
	);
};

const calcRectCenter = (rect: Rect): Point => ({
	x: rect.x + rect.width / 2,
	y: rect.y + rect.height / 2,
});

/**
 * Rewrite a point geometry's stored corner so its box of `size` is drawn centred on
 * `center` under the transform the object holds now (see calcPointDocDrawnTopLeft).
 */
const placePointObjectCenter = (
	object: ObjectRecord,
	center: Point,
	size: Dimensions,
): void => {
	const drawnTopLeft = calcPointDocDrawnTopLeft(center, size, object);
	// Rounded, unlike the corner scaleObject's rect case writes: that one comes off a
	// multiply, this one off an affine transform, whose float tail the doc would
	// otherwise keep (same rule as createPointObjectFactory).
	object.x = roundDocCoordinate(drawnTopLeft.x);
	object.y = roundDocCoordinate(drawnTopLeft.y);
};

/**
 * Shift an object by a delta, mutating it in place. A group moves with its children,
 * since the group itself stores no frame. A flow moves its own box alone: settling it
 * (settleFlows) is what brings its children along.
 *
 * @param object - Mutated in place
 * @param deltaX - Px to add to every x coordinate; positive moves right
 * @param deltaY - Px to add to every y coordinate; positive moves down
 * @param definitions - Type table `features.geometry` is read from
 */
export const translateObject = (
	object: ObjectRecord,
	deltaX: number,
	deltaY: number,
	definitions: DocDefinitions,
): void => {
	switch (geometryOf(object, definitions)) {
		// A point shape is placed by the same pair as a rect; only its size differs
		case "point":
		case "rect":
			object.x = readNumber(object.x) + deltaX;
			object.y = readNumber(object.y) + deltaY;
			break;
		case "ellipse":
			object.cx = readNumber(object.cx) + deltaX;
			object.cy = readNumber(object.cy) + deltaY;
			break;
		case "poly":
			object.points = readPoints(object.points).map((point) => ({
				x: point.x + deltaX,
				y: point.y + deltaY,
			}));
			break;
		case "none":
			for (const child of readChildren(object, definitions)) {
				translateObject(child, deltaX, deltaY, definitions);
			}
			break;
		default:
			break;
	}
};

/**
 * Put the coordinates {@link translateObject} writes on the grid a document stores
 * (roundDocCoordinate), mutating the object in place: a group's children at every
 * depth with it. Sizes and rotation are left alone, and a value already on the grid
 * is not written.
 *
 * @param object - Mutated in place
 * @param definitions - Type table `features.geometry` is read from; a type it does not know is left as it is
 */
export const roundObjectPlace = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): void => {
	const roundField = (key: "x" | "y" | "cx" | "cy"): void => {
		const value = object[key];
		if (typeof value === "number" && roundDocCoordinate(value) !== value) {
			object[key] = roundDocCoordinate(value);
		}
	};
	switch (geometryOf(object, definitions)) {
		case "point":
		case "rect":
			roundField("x");
			roundField("y");
			break;
		case "ellipse":
			roundField("cx");
			roundField("cy");
			break;
		case "poly": {
			const points = readPoints(object.points);
			const roundedPoints = roundDocPoints(points);
			if (
				roundedPoints.some(
					(rounded, index) =>
						rounded.x !== points[index].x || rounded.y !== points[index].y,
				)
			) {
				object.points = roundedPoints;
			}
			break;
		}
		case "none":
			for (const child of readChildren(object, definitions)) {
				roundObjectPlace(child, definitions);
			}
			break;
		default:
			break;
	}
};

/**
 * Scale an object about a fixed point, mutating it in place. Only geometry is scaled —
 * stroke width and font size are styling and stay as they are.
 *
 * A shape that states no `height` keeps stating none when `scaleY` is exactly 1, and
 * has the height it was drawn at written in otherwise: the scale is the caller stating
 * a height, and only a width-only change leaves the height to the text.
 *
 * A `geometry: "point"` shape has only its position scaled: its box is its content's,
 * so there is no extent to write. One named directly never reaches here, a resize
 * being a caller stating a size it has no field for
 * ({@link requireResizableObject}); one inside a group does, a group scale being a
 * change to the layout rather than to any one shape's size.
 *
 * @param object - Mutated in place
 * @param origin - World point that keeps its coordinates; the bounding box's top-left
 *   for a plain resize
 * @param scaleX - Horizontal factor; 1 leaves the width untouched
 * @param scaleY - Vertical factor; 1 leaves the height untouched
 * @param definitions - Type table `features.geometry` is read from
 */
export const scaleObject = (
	object: ObjectRecord,
	origin: Point,
	scaleX: number,
	scaleY: number,
	definitions: DocDefinitions,
): void => {
	const scalePoint = (point: Point): Point => ({
		x: origin.x + (point.x - origin.x) * scaleX,
		y: origin.y + (point.y - origin.y) * scaleY,
	});
	switch (geometryOf(object, definitions)) {
		case "rect": {
			const topLeft = scalePoint({
				x: readNumber(object.x),
				y: readNumber(object.y),
			});
			// Measured before the width moves, so a derived height is the one the text
			// took at the width being scaled away from rather than at the new one.
			const height = readObjectHeight(object, definitions);
			object.x = topLeft.x;
			object.y = topLeft.y;
			object.width = readNumber(object.width) * scaleX;
			// A change that leaves the vertical extent alone leaves a stated-no-height
			// shape stating none: re-wrapping at the new width is what such a shape is
			// for, so a width-only resize must not settle its height.
			if (object.height !== undefined || scaleY !== 1) {
				object.height = height * scaleY;
			}
			break;
		}
		case "ellipse": {
			const center = scalePoint({
				x: readNumber(object.cx),
				y: readNumber(object.cy),
			});
			object.cx = center.x;
			object.cy = center.y;
			object.rx = readNumber(object.rx) * scaleX;
			object.ry = readNumber(object.ry) * scaleY;
			break;
		}
		case "poly":
			object.points = readPoints(object.points).map(scalePoint);
			break;
		case "point": {
			// Its box is its content's, so only where the box sits scales. The centre is
			// what moves, not the stored corner: every other geometry's centre lands on
			// `scalePoint(centre)` — the corner moves and the size scales with it — so a
			// label centred under an icon stays centred under it only if this one does
			// the same. Scaling the corner instead would leave the label at the icon's
			// old centre, half the icon's growth to its left.
			const bounds = getObjectBounds(object, definitions);
			if (bounds !== null) {
				placePointObjectCenter(
					object,
					scalePoint(calcRectCenter(bounds)),
					bounds,
				);
			}
			break;
		}
		case "none":
			for (const child of readChildren(object, definitions)) {
				scaleObject(child, origin, scaleX, scaleY, definitions);
			}
			break;
		default:
			break;
	}
};

/**
 * Turn an object to an angle about its own centre, mutating it in place. A
 * `geometry: "point"` doc stores the corner its transform draws on top-left (see
 * GeometryType), so its `x`/`y` are rewritten for the centre to stay; every other
 * geometry stores its box before the transform, which the angle does not move.
 *
 * @param object - Mutated in place
 * @param rotation - Degrees within [0, 360), as requireRotationDegrees returns; 0 removes the property
 * @param definitions - Type table `features.transform`, `features.geometry` and a declared box are read from
 * @returns Whether the angle was written; false for a type without `features.transform`, left untouched
 */
export const rotateObject = (
	object: ObjectRecord,
	rotation: number,
	definitions: DocDefinitions,
): boolean => {
	// Measured before the angle changes: the stored corner is only read back to the
	// centre under the transform it was written with.
	const pointBounds =
		geometryOf(object, definitions) === "point"
			? getObjectBounds(object, definitions)
			: null;
	if (!applyRotation(object, rotation, definitions.get(object.type))) {
		return false;
	}
	if (pointBounds !== null) {
		placePointObjectCenter(object, calcRectCenter(pointBounds), pointBounds);
	}
	return true;
};
