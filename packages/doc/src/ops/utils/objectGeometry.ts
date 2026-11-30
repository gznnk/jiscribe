import {
	calcAffineTransformedPoint,
	calcBoundingBox,
	calcPolyBoundingBox,
	convertBoundingBoxToRect,
	degreesToRadians,
	type Dimensions,
	type Point,
	type Rect,
} from "@jiscribe/geometry";

import { type ObjectRecord, readChildren } from "./objectAccess";
import { applyRotation } from "./transformFields";
import { ConnectorFeatures } from "../../model/objects/connector/ConnectorDoc";
import type { GeometryType } from "../../model/objects/types/GeometryType";
import { isRichText } from "../../model/objects/types/text/RichText";
import {
	BODY_TEXT_SLOT_ID,
	type TextSlotStyle,
} from "../../model/objects/types/text/TextSlot";
import { isTextVerticalBasis } from "../../model/objects/types/text/TextVerticalBasis";
import { calcPointDocDrawnTopLeft } from "../../model/objects/utils/pointDocDrawnTopLeft";
import { readDocTransform } from "../../model/objects/utils/readDocTransform";
import {
	roundDocCoordinate,
	roundDocPoints,
} from "../../model/objects/utils/roundDocNumbers";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { supportsAutoHeight } from "../../plugin/supportsAutoHeight";
import {
	extractTextSlotStyleDefaults,
	readTextSlotStyleDefaults,
} from "../../registries/ObjectTextStyleDefaultsRegistry";
import { resolveAutoHeightPaddingEm } from "../../text/block/autoHeightComfortPadding";
import { calcAutoShapeHeight } from "../../text/block/calcAutoShapeHeight";
import type { TextMeasureFont } from "../../text/measure/TextMeasureFont";
import type { TextMeasurement } from "../../text/measure/TextMeasurement";
import { adoptTextMeasurement } from "../../text/measure/textMeasurementSlot";
import { resolveDocBodyFont } from "../../text/object/resolveDocBodyFont";
import { DocOperationError } from "../errors";

/** Type table every geometry helper resolves `features.geometry` through. */
export type DocDefinitions = ReadonlyMap<string, ObjectDocDefinition>;

/**
 * True for a connector, whose `points` are the route's waypoints rather than its own
 * shape and whose endpoints follow the objects it joins. Placement ops refuse it.
 */
export const isConnectorObject = (object: ObjectRecord): boolean =>
	object.type === ConnectorFeatures.type;

const geometryOf = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): GeometryType | undefined => definitions.get(object.type)?.features.geometry;

const readNumber = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) ? value : 0;

const readPoints = (value: unknown): Point[] =>
	Array.isArray(value) ? (value as Point[]) : [];

/**
 * The type's own defaults for its body slot, read off its definition in the order the
 * canvas's ObjectTextStyleDefaultsRegistry reads a registered one; undefined for a
 * type that declares none.
 */
export const readBodyTextStyleDefaults = (
	definition: ObjectDocDefinition,
): TextSlotStyle | undefined =>
	readTextSlotStyleDefaults(
		extractTextSlotStyleDefaults(definition.features, definition.defaults),
		BODY_TEXT_SLOT_ID,
	);

/**
 * Font the body of `object` is measured with: the type's own body defaults resolved
 * into whatever the object states itself ({@link resolveDocBodyFont}), the defaults
 * being the one part of it this layer has to look up.
 */
const resolveBodyFont = (
	object: ObjectRecord,
	definition: ObjectDocDefinition,
): TextMeasureFont =>
	resolveDocBodyFont(object, readBodyTextStyleDefaults(definition));

/**
 * Fields of an object that cannot move its derived height, so that changing one
 * does not throw the derivation away ({@link calcDerivationInputs}). Its position
 * is the whole list: the region a type declares is in the shape's own
 * coordinates, taken from its size and the fields its outline reads, and an op
 * that only moves the object leaves every one of those alone.
 */
const POSITION_FIELDS: ReadonlySet<string> = new Set(["x", "y"]);

/**
 * Everything about `object` the derivation reads, as one string to compare
 * against the string a cached height was derived under. Every field but its
 * position goes in, rather than the handful the shipped types happen to read:
 * `textRegion` takes the whole doc, so a type may read any field it declares,
 * and a field left out here would hand back a height derived before it changed.
 */
const calcDerivationInputs = (object: ObjectRecord): string =>
	JSON.stringify(
		Object.keys(object)
			.filter((field) => !POSITION_FIELDS.has(field))
			.sort()
			.map((field) => [field, object[field]]),
	);

/**
 * The last height derived for an object, kept against the object itself: the
 * ops mutate the objects they are given in place, so the identity that survives
 * an op is the identity to cache against. Module-level and weak, so an entry
 * lives exactly as long as the document holding the object and no doc has to be
 * closed for it to go.
 *
 * An entry is used only where every input it was derived under still reads the
 * same — the object's own fields, the type's definition, and the adopted
 * measurement — since any of them moving moves the answer. The measurement is
 * held by identity rather than by a version number: it is sealed for the life of
 * the process, so this only ever misses after a test has replaced it.
 */
const derivedHeightCache = new WeakMap<
	ObjectRecord,
	{
		definition: ObjectDocDefinition;
		measurement: TextMeasurement;
		inputs: string;
		height: number;
	}
>();

/**
 * Height of a rect-geometry object: the one the document states, or — for an
 * object that states none, which is how the format spells "size this from the
 * text" (`supportsAutoHeight`) — the one its text needs
 * ({@link calcAutoShapeHeight}). The derived height is a function of the text,
 * the width, the styling and the basis its body is placed against, any of which
 * the op about to run may just have
 * changed, so it is re-derived whenever any of them reads differently and only
 * then ({@link derivedHeightCache}) — which is what stops a batch op from
 * measuring the same untouched object once per pass.
 *
 * A derivation that cannot answer — an unknown type, a type whose height is not
 * the text's to decide, or a text that fits at no height at all — reads as 0,
 * which is what a missing number read as before auto height existed.
 */
const readObjectHeight = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): number => {
	if (object.height !== undefined) {
		return readNumber(object.height);
	}
	const definition = definitions.get(object.type);
	// The region test narrows the type only: a type supportsAutoHeight accepts is
	// a "body" one, which always declares a region (resolveDocDefinitions).
	if (definition?.textRegion === undefined || !supportsAutoHeight(definition)) {
		return 0;
	}
	const measurement = adoptTextMeasurement();
	const inputs = calcDerivationInputs(object);
	const cached = derivedHeightCache.get(object);
	if (
		cached !== undefined &&
		cached.definition === definition &&
		cached.measurement === measurement &&
		cached.inputs === inputs
	) {
		return cached.height;
	}
	const height =
		calcAutoShapeHeight(
			{ ...object, width: readNumber(object.width), height: 0 },
			isRichText(object.text) ? object.text : "",
			resolveBodyFont(object, definition),
			definition.textRegion,
			// An unknown value reads as the default rather than as an error: the ops
			// also run over objects the parser has not stripped, and the field is a
			// pure enum there too.
			isTextVerticalBasis(object.textVerticalBasis)
				? object.textVerticalBasis
				: undefined,
			resolveAutoHeightPaddingEm(definition),
		) ?? 0;
	derivedHeightCache.set(object, {
		definition,
		measurement,
		inputs,
		height,
	});
	return height;
};

/** Smallest box containing all of `boxes`, or null when there are none. */
export const unionBounds = (boxes: readonly Rect[]): Rect | null => {
	if (boxes.length === 0) {
		return null;
	}
	const left = Math.min(...boxes.map((box) => box.x));
	const top = Math.min(...boxes.map((box) => box.y));
	const right = Math.max(...boxes.map((box) => box.x + box.width));
	const bottom = Math.max(...boxes.map((box) => box.y + box.height));
	return { x: left, y: top, width: right - left, height: bottom - top };
};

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
		case "rect":
			return {
				x: readNumber(object.x),
				y: readNumber(object.y),
				width: readNumber(object.width),
				height: readObjectHeight(object, definitions),
			};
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
		case "poly": {
			const box = calcPolyBoundingBox(readPoints(object.points));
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
 * around its own centre, and every placement op here works on the untransformed box.
 *
 * A type declaring a box of its own (`ObjectDocDefinition.bounds`) is measured by
 * that declaration; every other type is measured from the fields its geometry
 * stores. A shape that states no `height` is measured at the height its text needs
 * ({@link readObjectHeight}), so it is placed, aligned and distributed by the box it is
 * actually drawn at rather than by a flat one.
 *
 * @param object - Any doc object; a group is measured from its children, which is where
 *   its frame comes from (see GroupDoc)
 * @param definitions - Type table the box declaration, `features.geometry` and a
 *   stated-no-height shape's `textRegion` are read from
 * @returns The box, or null for a connector, an empty group, a type this instance does
 *   not know, and a `geometry: "point"` type declaring no box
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
