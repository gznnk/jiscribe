import {
	calcFrameCenterFromTopCenter,
	calcPolyBoundingBox,
	collectPolyBoundsPoints,
	type Rect,
} from "@jiscribe/geometry";

import { isClosedPoly } from "./isClosedPoly";
import { isOwnTopEdgeMovedOffBoxTop } from "./isOwnTopEdgeMovedOffBoxTop";
import { readDocTransform } from "./readDocTransform";
import { geometryOf, readNumber, readPoints } from "./readGeometryFields";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { isRichText } from "../../model/objects/types/text/RichText";
import { isTextVerticalBasis } from "../../model/objects/types/text/TextVerticalBasis";
import { readTransformFeatures } from "../../model/objects/types/TransformFeatures";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { isConnectorObject } from "../connector/isConnectorObject";
import { resolveAutoHeightPaddingEm } from "../text/block/autoHeightComfortPadding";
import { calcAutoShapeHeight } from "../text/block/calcAutoShapeHeight";
import { calcOneLineAutoHeight } from "../text/block/calcOneLineAutoHeight";
import { supportsAutoHeight } from "../text/block/supportsAutoHeight";
import type { TextMeasureFont } from "../text/measure/TextMeasureFont";
import type { TextMeasurement } from "../text/measure/TextMeasurement";
import { adoptTextMeasurement } from "../text/measure/textMeasurementSlot";
import { readBodyTextStyleDefaults } from "../text/object/readBodyTextStyleDefaults";
import { resolveDocBodyFont } from "../text/object/resolveDocBodyFont";
import { readChildren } from "../tree/readChildren";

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
 * An unknown type, or one whose height is not the text's to decide, reads as 0,
 * which is what a missing number read as before auto height existed. A text that
 * fits at no height reads as the one-line box the canvas gives such a shape
 * before its first measurement ({@link calcOneLineAutoHeight}), so the ops place
 * and size a visible box rather than a 0-tall one.
 */
export const readObjectHeight = (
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
	const font = resolveBodyFont(object, definition);
	const paddingEm = resolveAutoHeightPaddingEm(definition);
	const height =
		calcAutoShapeHeight(
			{ ...object, width: readNumber(object.width), height: 0 },
			isRichText(object.text) ? object.text : "",
			font,
			definition.textRegion,
			// An unknown value reads as the default rather than as an error: the ops
			// also run over objects the parser has not stripped, and the field is a
			// pure enum there too.
			isTextVerticalBasis(object.textVerticalBasis)
				? object.textVerticalBasis
				: undefined,
			paddingEm,
		) ?? calcOneLineAutoHeight(font, paddingEm);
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
