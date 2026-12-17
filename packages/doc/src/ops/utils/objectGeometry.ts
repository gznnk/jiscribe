import {
	calcAffineTransformedPoint,
	calcBoundingBox,
	calcFrameCornerPoints,
	calcFrameKeyPoint,
	calcOrientedFrameFromPoints,
	calcRotatedFrameScaleFactors,
	calcRotatedPoint,
	collectPolyBoundsPoints,
	convertBoundingBoxToRect,
	degreesToRadians,
	type Dimensions,
	mapPolyVertex,
	normalizeAngleDeg,
	type Point,
	type PolyVertex,
	type Rect,
	type TransformedFrame,
} from "@jiscribe/geometry";

import { writeDocPoints } from "./polyFields";
import { applyRotation } from "./transformFields";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { GroupFeatures } from "../../model/objects/primitives/GroupDoc";
import {
	isPointsGeometry,
	type GeometryType,
} from "../../model/objects/types/GeometryType";
import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";
import { isUnresizableFrame } from "../../model/objects/types/TransformFeatures";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { isConnectorObject } from "../../rules/connector/isConnectorObject";
import { calcObjectTransformedFrame } from "../../rules/geometry/calcObjectTransformedFrame";
import { isClosedPoly } from "../../rules/geometry/isClosedPoly";
import {
	getObjectBounds,
	isAnchoredByTopEdge,
	readObjectHeight,
} from "../../rules/geometry/objectBounds";
import {
	getObjectOccupiedBounds,
	isTurnedOffAxis,
} from "../../rules/geometry/objectOccupiedBounds";
import { calcPointDocDrawnTopLeft } from "../../rules/geometry/pointDocDrawnTopLeft";
import { readDocTransform } from "../../rules/geometry/readDocTransform";
import {
	geometryOf,
	readNumber,
	readPoints,
} from "../../rules/geometry/readGeometryFields";
import {
	normalizeDocRotation,
	roundDocCoordinate,
	roundDocPoint,
	roundDocSize,
} from "../../rules/rounding/roundDocNumbers";
import { readChildren } from "../../rules/tree/readChildren";
import { DocOperationError } from "../errors";

/**
 * An object's `points` carried through a change of place. The poly geometry
 * carries each vertex's handles along (mapPolyVertex); a route keeps `x` / `y`
 * alone, whatever else a waypoint holds being nothing the type reads, and so
 * nothing to read as a handle.
 *
 * @param points - The object's `points` field, read leniently (readPoints)
 * @param features - The object's type's features; undefined for an unknown type,
 *   read as a route
 * @param mapPosition - Where a vertex goes; must return a fresh point
 * @param mapOffset - What a handle becomes; must return a fresh point
 */
const mapDocVertices = (
	points: unknown,
	features: ObjectFeatures | undefined,
	mapPosition: (point: Point) => Point,
	mapOffset: (offset: Point) => Point,
): PolyVertex[] =>
	features?.geometry === "poly"
		? readPoints(points).map((vertex) =>
				mapPolyVertex(vertex, mapPosition, mapOffset),
			)
		: readPoints(points).map((vertex) => mapPosition(vertex));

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

/** Why `object` has no box, as requireObjectBounds and requireObjectOccupiedBounds report it. */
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
 * {@link getObjectOccupiedBounds} that fails instead of returning null, for the ops
 * that move or line objects up by the box they are drawn in (setPosition(s), align,
 * distribute).
 *
 * @param object - Object to measure
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 * @returns The box it occupies, turned and flipped as drawn
 * @throws {@link DocOperationError} for a connector, an empty group, or an unknown type
 */
export const requireObjectOccupiedBounds = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): Rect => {
	const bounds = getObjectOccupiedBounds(object, definitions);
	if (bounds === null) {
		throw new DocOperationError(describeMissingBounds(object, definitions));
	}
	return bounds;
};

/**
 * Refuses an object whose size is not the document's to set: a `geometry: "point"`
 * shape, whose box is measured from its own content every time it is read, so there
 * is no extent for a resize to write, whatever its type declares; and one of a frame
 * type declaring no `resize` in `features.transform` (isUnresizableFrame), which is
 * moved but never resized. A block text (isBlockLayoutText) of a type declaring `resize` never
 * reaches here: the resize rewrites the width it wraps in instead. Every other
 * geometry keeps its box in fields a resize rewrites. An object of a type this
 * build does not know passes, left to {@link requireObjectBounds}.
 *
 * Separate from {@link requireObjectBounds} because such a shape does have a box:
 * it reports one, aligns and distributes by it, and is moved by it. Only stating a
 * size for it is refused, which is why the check sits with the op that states one
 * rather than with the measurement — and why a group scale, which states a layout
 * rather than any one shape's size, goes through and moves such a shape
 * ({@link scaleObject}).
 *
 * @param object - Object a resize is about to be planned for
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 * @throws {@link DocOperationError} for a point-geometry object, pointing at the fields
 *   its content is laid out in instead; for a frame type declaring no `resize`, saying it
 *   is moved instead
 */
export const requireResizableObject = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): void => {
	const features = definitions.get(object.type)?.features;
	if (features === undefined) {
		return;
	}
	if (features.geometry === "point") {
		throw new DocOperationError(
			`${object.id} ("${object.type}") has no size of its own to set: its box is measured from its content, so change the fields that content is laid out in — a text's textLayout, say — rather than the box`,
		);
	}
	if (isUnresizableFrame(features)) {
		throw new DocOperationError(
			`${object.id} ("${object.type}") cannot be resized: its type is moved but never resized (list_types: transform.resize is false), so move it instead`,
		);
	}
};

/**
 * Whether anything a group's scale reaches, at any depth, answers `isMatch`; false for
 * an object that is not a group.
 *
 * @param object - Any doc object
 * @param isMatch - Asked of each descendant on its own, nested groups included
 * @param definitions - Type table `features.geometry` and the children are read from
 */
export const holdsDescendantWhere = (
	object: ObjectRecord,
	isMatch: (descendant: ObjectRecord) => boolean,
	definitions: DocDefinitions,
): boolean =>
	geometryOf(object, definitions) === "none" &&
	readChildren(object, definitions).some(
		(child) =>
			isMatch(child) || holdsDescendantWhere(child, isMatch, definitions),
	);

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
	// Rounded as the type's mapper rounds it on save (roundDocNumbers).
	object.x = roundDocCoordinate(drawnTopLeft.x);
	object.y = roundDocCoordinate(drawnTopLeft.y);
};

/**
 * Rewrite a rect geometry's stored pair so its box of `size` is centred on `center`,
 * under whichever reading of the pair applies to the object as it now stands (see
 * getObjectBounds): call it once the fields deciding that — `height`, `rotation`,
 * `flipY` — are written. Anchored by its top edge, the object keeps the box's
 * `topCenter` key point, so a derived height differing from `size.height` grows the
 * box away from that edge.
 */
export const placeRectObjectCenter = (
	object: ObjectRecord,
	center: Point,
	size: Dimensions,
	definitions: DocDefinitions,
): void => {
	const storedPair = isAnchoredByTopEdge(object, definitions)
		? calcFrameKeyPoint(
				{
					cx: center.x,
					cy: center.y,
					width: size.width,
					height: size.height,
					...readDocTransform(object),
				},
				"topCenter",
			)
		: { x: center.x, y: center.y - size.height / 2 };
	// Rounded as the type's mapper rounds it on save (roundDocNumbers).
	object.x = roundDocCoordinate(storedPair.x - size.width / 2);
	object.y = roundDocCoordinate(storedPair.y);
};

/**
 * Shift an object by a delta, mutating it in place, the coordinates it writes rounded
 * as the canvas saves them (roundDocNumbers). A group moves with its children, since
 * the group itself stores no frame.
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
			object.x = roundDocCoordinate(readNumber(object.x) + deltaX);
			object.y = roundDocCoordinate(readNumber(object.y) + deltaY);
			break;
		case "ellipse":
			object.cx = roundDocCoordinate(readNumber(object.cx) + deltaX);
			object.cy = roundDocCoordinate(readNumber(object.cy) + deltaY);
			break;
		case "poly":
		case "route":
			// A handle is an offset, which a move leaves as it is.
			object.points = mapDocVertices(
				object.points,
				definitions.get(object.type)?.features,
				(point) => ({
					x: roundDocCoordinate(point.x + deltaX),
					y: roundDocCoordinate(point.y + deltaY),
				}),
				roundDocPoint,
			);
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
 * Move a frame so its centre lands on `scalePoint` of where it is, keeping its size,
 * the coordinates it writes rounded as the canvas saves them (roundDocNumbers): a
 * rect's `x`/`y` and an ellipse's `cx`/`cy` are rewritten, a point shape's stored
 * corner is placed around the moved centre (placePointObjectCenter).
 */
const moveObjectCenter = (
	object: ObjectRecord,
	scalePoint: (point: Point) => Point,
	geometry: GeometryType,
	definitions: DocDefinitions,
): void => {
	const bounds = getObjectBounds(object, definitions);
	if (bounds === null) {
		return;
	}
	const center = scalePoint(calcRectCenter(bounds));
	switch (geometry) {
		case "rect":
			object.x = roundDocCoordinate(
				readNumber(object.x) + center.x - (bounds.x + bounds.width / 2),
			);
			object.y = roundDocCoordinate(
				readNumber(object.y) + center.y - (bounds.y + bounds.height / 2),
			);
			break;
		case "ellipse":
			object.cx = roundDocCoordinate(center.x);
			object.cy = roundDocCoordinate(center.y);
			break;
		case "point":
			placePointObjectCenter(object, center, bounds);
			break;
		default:
			break;
	}
};

/**
 * Scale an object about a fixed point, mutating it in place, the geometry it writes
 * rounded as the canvas saves it (roundDocNumbers). Only geometry is scaled — stroke
 * width and font size are styling and stay as they are.
 *
 * A shape that states no `height` keeps stating none when `scaleY` is exactly 1, and
 * has the height it was drawn at written in otherwise: the scale is the caller stating
 * a height, and only a width-only change leaves the height to the text.
 *
 * A `geometry: "point"` shape has only its position scaled: its box is its content's,
 * so there is no extent to write. So has a frame type declaring no `resize`
 * (isUnresizableFrame): its centre lands where the scale puts it and its size stays.
 * One named directly never reaches here, a resize being a caller stating a size it
 * has no field for ({@link requireResizableObject}); one inside a group does, a group
 * scale being a change to the layout rather than to any one shape's size.
 *
 * A shape is scaled along its own axes whatever its turn, so a turned one's drawn
 * corners and centre move. A group's members turned off the world axes are scaled
 * along those axes instead, about their centres ({@link scaleGroupMember}).
 *
 * @param object - Mutated in place
 * @param origin - World point that keeps its coordinates; resizeObject passes the
 *   untransformed box's top-left for a shape, and for a group the top-left of the box
 *   it reports
 * @param scaleX - Horizontal factor; 1 leaves the width untouched
 * @param scaleY - Vertical factor; 1 leaves the height untouched
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 */
export const scaleObject = (
	object: ObjectRecord,
	origin: Point,
	scaleX: number,
	scaleY: number,
	definitions: DocDefinitions,
): void => {
	const scalePoint = (point: Point): Point =>
		scalePointAbout(point, origin, scaleX, scaleY);
	const scaleDocPoint = (point: Point): Point =>
		roundDocPoint(scalePoint(point));
	const features = definitions.get(object.type)?.features;
	if (features !== undefined && isUnresizableFrame(features)) {
		moveObjectCenter(object, scalePoint, features.geometry, definitions);
		return;
	}
	switch (geometryOf(object, definitions)) {
		case "rect": {
			if (isAnchoredByTopEdge(object, definitions)) {
				scaleTopEdgeAnchoredRect(
					object,
					scalePoint,
					scaleX,
					scaleY,
					definitions,
				);
				break;
			}
			const topLeft = scaleDocPoint({
				x: readNumber(object.x),
				y: readNumber(object.y),
			});
			// Measured before the width moves, so a derived height is the one the text
			// took at the width being scaled away from rather than at the new one.
			const height = readObjectHeight(object, definitions);
			object.x = topLeft.x;
			object.y = topLeft.y;
			object.width = roundDocSize(readNumber(object.width) * scaleX);
			// A change that leaves the vertical extent alone leaves a stated-no-height
			// shape stating none: re-wrapping at the new width is what such a shape is
			// for, so a width-only resize must not settle its height.
			if (object.height !== undefined || scaleY !== 1) {
				object.height = roundDocSize(height * scaleY);
			}
			break;
		}
		case "ellipse": {
			const center = scaleDocPoint({
				x: readNumber(object.cx),
				y: readNumber(object.cy),
			});
			object.cx = center.x;
			object.cy = center.y;
			object.rx = roundDocSize(readNumber(object.rx) * scaleX);
			object.ry = roundDocSize(readNumber(object.ry) * scaleY);
			break;
		}
		case "poly":
		case "route":
			// A handle is an offset, so it takes the factors without the origin.
			object.points = mapDocVertices(
				object.points,
				definitions.get(object.type)?.features,
				scaleDocPoint,
				(offset) =>
					roundDocPoint({ x: offset.x * scaleX, y: offset.y * scaleY }),
			);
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
				scaleGroupMember(child, origin, scaleX, scaleY, definitions);
			}
			break;
		default:
			break;
	}
};

/**
 * The rect case of {@link scaleObject} for a shape whose stored pair anchors its own top
 * edge ({@link isAnchoredByTopEdge}), which is not its box's corner: the box is scaled
 * as any other, then the pair is written back under the rule the shape is left under.
 * One that keeps stating no height keeps the top edge of the box scaled at the height
 * it was drawn at, the height re-derived at the new width moving its bottom edge alone.
 */
const scaleTopEdgeAnchoredRect = (
	object: ObjectRecord,
	scalePoint: (point: Point) => Point,
	scaleX: number,
	scaleY: number,
	definitions: DocDefinitions,
): void => {
	const bounds = requireObjectBounds(object, definitions);
	const width = roundDocSize(bounds.width * scaleX);
	const height =
		scaleY === 1 ? bounds.height : roundDocSize(bounds.height * scaleY);
	object.width = width;
	if (scaleY !== 1) {
		object.height = height;
	}
	placeRectObjectCenter(
		object,
		scalePoint(calcRectCenter(bounds)),
		{ width, height },
		definitions,
	);
};

/** `point` scaled about `origin` by the two factors, unrounded. */
const scalePointAbout = (
	point: Point,
	origin: Point,
	scaleX: number,
	scaleY: number,
): Point => ({
	x: origin.x + (point.x - origin.x) * scaleX,
	y: origin.y + (point.y - origin.y) * scaleY,
});

/**
 * One member of a group being scaled by world-axis factors, mutating it in place. A
 * member turned off the world axes ({@link isTurnedOffAxis}) has its centre scaled about
 * `origin` and its own extents by the factors its turn gives them
 * (calcRotatedFrameScaleFactors), its angle and flips left as they are; every other
 * member, and one of a frame type declaring no `resize` (isUnresizableFrame), is scaled
 * as {@link scaleObject} scales a shape named directly. The member's
 * angle is read on its own, the group's left out, as the box the group reports leaves
 * it out.
 */
const scaleGroupMember = (
	member: ObjectRecord,
	origin: Point,
	scaleX: number,
	scaleY: number,
	definitions: DocDefinitions,
): void => {
	const geometry = geometryOf(member, definitions);
	const features = definitions.get(member.type)?.features;
	if (
		(geometry !== "rect" && geometry !== "ellipse") ||
		!isTurnedOffAxis(member, definitions) ||
		(features !== undefined && isUnresizableFrame(features))
	) {
		scaleObject(member, origin, scaleX, scaleY, definitions);
		return;
	}
	const { widthFactor, heightFactor } = calcRotatedFrameScaleFactors(
		degreesToRadians(readDocTransform(member).rotation),
		scaleX,
		scaleY,
	);
	if (geometry === "ellipse") {
		const center = roundDocPoint(
			scalePointAbout(
				{ x: readNumber(member.cx), y: readNumber(member.cy) },
				origin,
				scaleX,
				scaleY,
			),
		);
		member.cx = center.x;
		member.cy = center.y;
		member.rx = roundDocSize(readNumber(member.rx) * widthFactor);
		member.ry = roundDocSize(readNumber(member.ry) * heightFactor);
		return;
	}
	const width = readNumber(member.width);
	const height = readObjectHeight(member, definitions);
	const isAnchored = isAnchoredByTopEdge(member, definitions);
	const center = scalePointAbout(
		isAnchored
			? calcRectCenter(requireObjectBounds(member, definitions))
			: {
					x: readNumber(member.x) + width / 2,
					y: readNumber(member.y) + height / 2,
				},
		origin,
		scaleX,
		scaleY,
	);
	const newWidth = roundDocSize(width * widthFactor);
	// A shape stating no height keeps stating none unless its own height is scaled, as
	// the canvas drops auto height only on the axis a resize writes
	// (dropAutoHeightOnResize).
	if (isAnchored && heightFactor === 1) {
		member.width = newWidth;
		placeRectObjectCenter(
			member,
			center,
			{ width: newWidth, height },
			definitions,
		);
		return;
	}
	const newHeight = roundDocSize(height * heightFactor);
	member.x = roundDocCoordinate(center.x - newWidth / 2);
	member.y = roundDocCoordinate(center.y - newHeight / 2);
	member.width = newWidth;
	member.height = newHeight;
};

/**
 * One object below a group, as a group turn moves it: a nested group has only its
 * angle to turn, a poly shape its vertices, and any other member its frame, measured
 * once before anything moves.
 */
type GroupMemberTurn =
	| { kind: "group"; member: ObjectRecord }
	| { kind: "poly"; member: ObjectRecord; features: ObjectFeatures }
	| {
			kind: "frame";
			member: ObjectRecord;
			frame: TransformedFrame;
			geometry: GeometryType | undefined;
	  };

/**
 * Every object below a group that a turn of it moves, nested groups' members
 * included. A connector, and a member with no frame (a `geometry: "point"` type
 * declaring no box, say), are left out.
 */
const planGroupMemberTurns = (
	group: ObjectRecord,
	definitions: DocDefinitions,
): GroupMemberTurn[] =>
	readChildren(group, definitions).flatMap((member): GroupMemberTurn[] => {
		if (member.type === GroupFeatures.type) {
			return [
				{ kind: "group", member },
				...planGroupMemberTurns(member, definitions),
			];
		}
		if (isConnectorObject(member)) {
			return [];
		}
		const geometry = geometryOf(member, definitions);
		const features = definitions.get(member.type)?.features;
		if (features !== undefined && isPointsGeometry(features.geometry)) {
			return [{ kind: "poly", member, features }];
		}
		const frame = calcObjectTransformedFrame(member, definitions);
		return frame === null ? [] : [{ kind: "frame", member, frame, geometry }];
	});

/**
 * Every corner and vertex a group's frame encloses, the way the canvas fits it
 * (calculateGroupOrientedBounds): a member's corners turned and flipped with it, and a
 * poly shape's vertices, or the points along its curves where it has any
 * (collectPolyBoundsPoints).
 */
const collectGroupFramePoints = (turns: readonly GroupMemberTurn[]): Point[] =>
	turns.flatMap((turn) => {
		switch (turn.kind) {
			case "poly":
				return turn.features.geometry === "poly"
					? collectPolyBoundsPoints(
							readPoints(turn.member.points),
							isClosedPoly(turn.features),
						)
					: readPoints(turn.member.points);
			case "frame":
				return calcFrameCornerPoints(turn.frame);
			default:
				return [];
		}
	});

/**
 * Turn a group's members by `delta` degrees about `centre`, mutating them in place, as
 * the canvas does when the group is turned (rotateChildren): each member's centre
 * orbits `centre` and its own angle grows by `delta`, a poly shape's vertices orbit it
 * instead, the handles of the poly geometry turning by `delta` with them, and a
 * nested group's angle grows too. Flips are left as they are.
 */
const rotateGroupMembers = (
	turns: readonly GroupMemberTurn[],
	centre: Point,
	delta: number,
	definitions: DocDefinitions,
): void => {
	const radians = degreesToRadians(delta);
	const orbit = (point: Point): Point =>
		calcRotatedPoint(point.x, point.y, centre.x, centre.y, radians);
	const turnOffset = (offset: Point): Point =>
		calcRotatedPoint(offset.x, offset.y, 0, 0, radians);
	const turnOwnAngle = (member: ObjectRecord): void => {
		applyRotation(
			member,
			normalizeDocRotation(readDocTransform(member).rotation + delta),
			definitions.get(member.type),
		);
	};

	for (const turn of turns) {
		const { member } = turn;
		if (turn.kind === "group") {
			turnOwnAngle(member);
			continue;
		}
		if (turn.kind === "poly") {
			writeDocPoints(
				member,
				mapDocVertices(member.points, turn.features, orbit, turnOffset),
				turn.features,
			);
			continue;
		}
		const { frame, geometry } = turn;
		const newCentre = orbit({ x: frame.cx, y: frame.cy });
		const wasAnchored = isAnchoredByTopEdge(member, definitions);
		turnOwnAngle(member);
		if (geometry === "point") {
			// Placed after the angle changes: the stored corner is the one drawn under it.
			placePointObjectCenter(member, newCentre, frame);
			continue;
		}
		if (wasAnchored || isAnchoredByTopEdge(member, definitions)) {
			// Likewise: the stored pair of a shape anchored by its top edge is read under
			// its angle.
			placeRectObjectCenter(member, newCentre, frame, definitions);
			continue;
		}
		translateObject(
			member,
			newCentre.x - frame.cx,
			newCentre.y - frame.cy,
			definitions,
		);
	}
};

/**
 * The group case of setRotation (see there): the members turn about the centre of the
 * group's frame by the difference between the two angles. The stored angle is read
 * normalized, so a stored -30 set to 330 moves nothing and is rewritten as 330.
 */
const rotateGroup = (
	group: ObjectRecord,
	rotation: number,
	definitions: DocDefinitions,
): void => {
	const newRotation = normalizeDocRotation(rotation);
	const oldRotation = normalizeAngleDeg(readDocTransform(group).rotation);
	if (newRotation !== oldRotation) {
		const turns = planGroupMemberTurns(group, definitions);
		// The orientation decides the frame's centre; the flips do not.
		const frame = calcOrientedFrameFromPoints(
			collectGroupFramePoints(turns),
			1,
			1,
			oldRotation,
		);
		if (frame !== null) {
			rotateGroupMembers(
				turns,
				{ x: frame.cx, y: frame.cy },
				newRotation - oldRotation,
				definitions,
			);
		}
	}
	applyRotation(group, newRotation, definitions.get(group.type));
};

/**
 * Turn an object to an angle about its own centre, mutating it in place. A
 * `geometry: "point"` doc stores the corner its transform draws on top-left (see
 * GeometryType), and a rect storing no height its own top edge (see getObjectBounds),
 * so their `x`/`y` are rewritten for the centre to stay; every other geometry stores
 * its box before the transform, which the angle does not move. A group turns its
 * members with it ({@link rotateGroup}).
 *
 * @param object - Mutated in place, and so are a group's members
 * @param rotation - Degrees within [0, 360), as requireRotationDegrees returns; 0 removes the property
 * @param definitions - Type table `features.transform`, `features.geometry` and a declared box are read from
 * @returns Whether the angle was written; false for a type taking no rotation (acceptsRotation: no
 *   `turnAndFlip`), left untouched
 */
export const rotateObject = (
	object: ObjectRecord,
	rotation: number,
	definitions: DocDefinitions,
): boolean => {
	if (object.type === GroupFeatures.type) {
		rotateGroup(object, rotation, definitions);
		return true;
	}
	// Measured before the angle changes: the stored pair is only read back to the
	// centre under the transform it was written with.
	const geometry = geometryOf(object, definitions);
	const pointBounds =
		geometry === "point" ? getObjectBounds(object, definitions) : null;
	const wasAnchored = isAnchoredByTopEdge(object, definitions);
	const rectBounds =
		geometry === "rect" && object.height === undefined
			? getObjectBounds(object, definitions)
			: null;
	if (!applyRotation(object, rotation, definitions.get(object.type))) {
		return false;
	}
	if (pointBounds !== null) {
		placePointObjectCenter(object, calcRectCenter(pointBounds), pointBounds);
	}
	if (
		rectBounds !== null &&
		(wasAnchored || isAnchoredByTopEdge(object, definitions))
	) {
		placeRectObjectCenter(
			object,
			calcRectCenter(rectBounds),
			rectBounds,
			definitions,
		);
	}
	return true;
};
