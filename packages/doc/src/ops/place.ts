import {
	calcFrameCenterFromTopCenter,
	calcFrameKeyPoint,
	type Point,
	type Rect,
	type TransformedFrame,
} from "@jiscribe/geometry";

import { DocOperationError } from "./errors";
import { batchItemError } from "./utils/batchErrors";
import { isBlockLayoutText } from "./utils/extraFields";
import { requireFiniteNumber } from "./utils/numberArgs";
import {
	findRepeatedIds,
	rejectIds,
	requireObject,
	requireObjects,
} from "./utils/objectAccess";
import {
	holdsDescendantWhere,
	placeRectObjectCenter,
	requireObjectBounds,
	requireObjectOccupiedBounds,
	requireResizableObject,
	scaleObject,
	translateObject,
} from "./utils/objectGeometry";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import { GroupFeatures } from "../model/objects/primitives/GroupDoc";
import {
	isUnresizableFrame,
	readTransformFeatures,
} from "../model/objects/types/TransformFeatures";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import { calcObjectTransformedFrame } from "../rules/geometry/calcObjectTransformedFrame";
import { isOwnTopEdgeMovedOffBoxTop } from "../rules/geometry/isOwnTopEdgeMovedOffBoxTop";
import {
	isAnchoredByTopEdge,
	readObjectHeight,
} from "../rules/geometry/objectBounds";
import { isTurnedOffAxis } from "../rules/geometry/objectOccupiedBounds";
import { readDocTransform } from "../rules/geometry/readDocTransform";
import { geometryOf } from "../rules/geometry/readGeometryFields";
import { roundDocSize } from "../rules/rounding/roundDocNumbers";
import { supportsAutoHeight } from "../rules/text/block/supportsAutoHeight";
import { readChildren } from "../rules/tree/readChildren";

/**
 * Position an object is moved to, as the top-left of the box it occupies as drawn — the box
 * `getObjectBounds` reports, around its turned frame for a turned object.
 */
export type SetPositionParams = {
	/** New left edge in px; omitted keeps the current one. */
	x?: number;
	/** New top edge in px; omitted keeps the current one. */
	y?: number;
};

/**
 * Move one object so the box it occupies as drawn starts at the given position, mutating
 * `doc` in place. The box is the one `getObjectBounds` reports — for a turned object the
 * box around its turned frame, which its stored `x` / `y` differ from — so a position read
 * from there leaves the object where it is. The object is translated, never turned.
 *
 * A group moves with its children, and connectors attached to the object follow it because
 * their endpoints are resolved from the objects they own, not stored as coordinates.
 *
 * @param doc - Mutated in place
 * @param id - Id of the object to move; must exist in the root tree
 * @param params - Target top-left; an omitted axis is left where it is
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 * @throws {@link DocOperationError} when the id is missing, or names a connector or another
 *   object with no position of its own
 */
export const setPosition = (
	doc: CanvasDoc,
	id: string,
	params: SetPositionParams,
	definitions: DocDefinitions,
): void => {
	if (params.x !== undefined) {
		requireFiniteNumber(params.x, "x");
	}
	if (params.y !== undefined) {
		requireFiniteNumber(params.y, "y");
	}
	const { object } = requireObject(doc, id, definitions);
	const bounds = requireObjectOccupiedBounds(object, definitions);
	translateObject(
		object,
		(params.x ?? bounds.x) - bounds.x,
		(params.y ?? bounds.y) - bounds.y,
		definitions,
	);
};

/** One object's new position in a {@link setPositions} call. */
export type SetPositionEntry = { id: string } & SetPositionParams;

/**
 * Move several objects to positions of their own, mutating `doc` in place.
 *
 * Each entry carries an absolute top-left of the box the object occupies as drawn, read as
 * {@link setPosition} reads it, so this is the op for laying objects out at
 * computed coordinates; to shift a cluster while keeping its internal layout, give one delta
 * to {@link translateObjects} instead.
 *
 * @param doc - Mutated in place
 * @param entries - Target top-left per object, applied in the order given; an omitted axis
 *   leaves that object where it is, and a repeated id ends up where its last entry says
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 * @throws {@link DocOperationError} before touching the doc: for a missing id, naming every
 *   missing one at once; for an id with no position of its own, identified as `entries[i] (id)`
 */
export const setPositions = (
	doc: CanvasDoc,
	entries: readonly SetPositionEntry[],
	definitions: DocDefinitions,
): void => {
	const locations = requireObjects(
		doc,
		entries.map(({ id }) => id),
		definitions,
	);
	// Measure every object first: a mid-way failure would leave half the batch moved.
	locations.forEach(({ object }, index) => {
		try {
			requireObjectOccupiedBounds(object, definitions);
		} catch (error) {
			throw batchItemError("entries", index, object.id, error);
		}
	});
	locations.forEach(({ object }, index) => {
		// Measured again per entry, so a second entry for the same object reads where the
		// first one put it rather than a stale box.
		const bounds = requireObjectOccupiedBounds(object, definitions);
		translateObject(
			object,
			(entries[index].x ?? bounds.x) - bounds.x,
			(entries[index].y ?? bounds.y) - bounds.y,
			definitions,
		);
	});
};

/**
 * Shift several objects by the same delta, mutating `doc` in place. The way to move a
 * cluster without disturbing its internal layout.
 *
 * @param doc - Mutated in place
 * @param ids - Ids to shift; all must exist, and none may be a connector
 * @param deltaX - Px to add to every x coordinate; positive moves right
 * @param deltaY - Px to add to every y coordinate; positive moves down
 * @param definitions - Type table `features.geometry` is read from
 * @throws {@link DocOperationError} before touching the doc when any id is missing or
 *   cannot be positioned, so a rejected call leaves the doc untouched
 */
export const translateObjects = (
	doc: CanvasDoc,
	ids: readonly string[],
	deltaX: number,
	deltaY: number,
	definitions: DocDefinitions,
): void => {
	requireFiniteNumber(deltaX, "deltaX");
	requireFiniteNumber(deltaY, "deltaY");
	const locations = requireObjects(doc, ids, definitions);
	// Measure every object first: a mid-way failure would leave half the cluster moved.
	locations.forEach(({ object }) => requireObjectBounds(object, definitions));
	for (const { object } of locations) {
		translateObject(object, deltaX, deltaY, definitions);
	}
};

/**
 * New size for an object. The top-left of the box `getObjectBounds` reports for it stays
 * where it is, whatever the object's turn.
 */
export type ResizeObjectParams = {
	/**
	 * New width in px; omitted keeps the current one. A shape's own, before its rotation;
	 * a group's is the width of the box `getObjectBounds` reports for it.
	 */
	width?: number;
	/**
	 * New height in px; omitted keeps the current one. A shape's own, before its rotation;
	 * a group's is the height of the box `getObjectBounds` reports for it.
	 */
	height?: number;
};

/**
 * An object cleared for resizing: one scaled from `bounds` to the target extents, or a
 * block text (isBlockLayoutText), which has only the width it wraps in rewritten.
 * `pinnedTopLeft` is the top-left of the box the object reports (getObjectOccupiedBounds)
 * before the resize, which it is moved back onto afterwards; null where the resize cannot
 * move that corner ({@link pinsReportedTopLeft}).
 */
type ResizePlan =
	| {
			kind: "scale";
			object: ObjectRecord;
			bounds: Rect;
			width: number;
			height: number;
			pinnedTopLeft: Point | null;
	  }
	| {
			kind: "blockWidth";
			object: ObjectRecord;
			width: number | undefined;
			pinnedTopLeft: Point | null;
	  };

/**
 * Whether a shape's resize can move the top-left of the box it reports: when it is
 * turned off the world axes, or when its stored pair anchors its own top edge
 * (isAnchoredByTopEdge), the height its text then takes growing the box from there.
 */
const shapeMovesReportedTopLeft = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean =>
	isTurnedOffAxis(object, definitions) ||
	isAnchoredByTopEdge(object, definitions);

/**
 * Whether a resize can move the top-left of the box `object` reports, which then has to
 * be measured and put back; decided from the object's shape, never from a measured
 * difference, whose float tails and rounding would turn into real moves. A shape can
 * as {@link shapeMovesReportedTopLeft} says, a group when something in it at any depth
 * can, and a block text, whose stored corner is the one drawn top-left under its
 * transform (calcPointDocDrawnTopLeft), whenever it is turned or flipped at all.
 */
const pinsReportedTopLeft = (
	object: ObjectRecord,
	isBlockText: boolean,
	definitions: DocDefinitions,
): boolean => {
	if (isBlockText) {
		const { rotation, scaleX, scaleY } = readDocTransform(object);
		return rotation % 360 !== 0 || scaleX !== 1 || scaleY !== 1;
	}
	return geometryOf(object, definitions) === "none"
		? holdsDescendantWhere(
				object,
				(descendant) => shapeMovesReportedTopLeft(descendant, definitions),
				definitions,
			)
		: shapeMovesReportedTopLeft(object, definitions);
};

/**
 * Settle the new wrap width of a block text (isBlockLayoutText), writing nothing. Its
 * height is measured from its content, so a height asked for is refused rather than
 * dropped.
 */
const planBlockTextResize = (
	object: ObjectRecord,
	params: ResizeObjectParams,
	definitions: DocDefinitions,
): ResizePlan => {
	if (params.height !== undefined) {
		throw new DocOperationError(
			`${object.id} ("${object.type}") has no height of its own to set: its height is measured from its content, so resize it by width alone`,
		);
	}
	if (params.width === undefined) {
		return {
			kind: "blockWidth",
			object,
			width: undefined,
			pinnedTopLeft: null,
		};
	}
	const width = requireFiniteNumber(params.width, "width");
	if (width <= 0) {
		throw new DocOperationError(
			`${object.id} cannot be resized to width ${width}: it must be greater than 0`,
		);
	}
	if (!pinsReportedTopLeft(object, true, definitions)) {
		return { kind: "blockWidth", object, width, pinnedTopLeft: null };
	}
	const { x, y } = requireObjectOccupiedBounds(object, definitions);
	return { kind: "blockWidth", object, width, pinnedTopLeft: { x, y } };
};

/** Settle one object's target size and reject what cannot be scaled, writing nothing. */
const planResize = (
	object: ObjectRecord,
	params: ResizeObjectParams,
	definitions: DocDefinitions,
): ResizePlan => {
	const definition = definitions.get(object.type);
	// A type declaring no resize falls through to be refused, block text or not.
	if (
		definition?.features.geometry === "point" &&
		!isUnresizableFrame(definition.features) &&
		isBlockLayoutText(definition, object.textLayout)
	) {
		return planBlockTextResize(object, params, definitions);
	}
	requireResizableObject(object, definitions);
	const ownBounds = requireObjectBounds(object, definitions);
	const reportedBounds = pinsReportedTopLeft(object, false, definitions)
		? requireObjectOccupiedBounds(object, definitions)
		: null;
	// A group is sized by the box it reports, a shape by its own before its turn. The two
	// are the same box for a group nothing in which is turned off the axes.
	const bounds =
		reportedBounds !== null && geometryOf(object, definitions) === "none"
			? reportedBounds
			: ownBounds;
	const pinnedTopLeft =
		reportedBounds === null
			? null
			: { x: reportedBounds.x, y: reportedBounds.y };
	const width = params.width ?? bounds.width;
	const height = params.height ?? bounds.height;
	// Before the comparison below: NaN fails every comparison, so it would read as a
	// size greater than 0 and be written as the object's extent
	requireFiniteNumber(width, "width");
	requireFiniteNumber(height, "height");
	if (width <= 0 || height <= 0) {
		throw new DocOperationError(
			`${object.id} cannot be resized to ${width}x${height}: both sides must be greater than 0`,
		);
	}
	// Scaled by width / bounds.width, a box that is not finite would come out 0 wide
	if (!Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) {
		throw new DocOperationError(
			`${object.id} has a bounding box too large to be finite, so it cannot be scaled to a size`,
		);
	}
	if (
		(bounds.width === 0 && width !== 0) ||
		(bounds.height === 0 && height !== 0)
	) {
		throw new DocOperationError(
			`${object.id} has a zero-width or zero-height bounding box, so it cannot be scaled to a size`,
		);
	}
	return { kind: "scale", object, bounds, width, height, pinnedTopLeft };
};

/** Move `object` so the box it reports starts at `pinnedTopLeft` again, after a change of its size. */
const restoreReportedTopLeft = (
	object: ObjectRecord,
	pinnedTopLeft: Point,
	definitions: DocDefinitions,
): void => {
	const after = requireObjectOccupiedBounds(object, definitions);
	translateObject(
		object,
		pinnedTopLeft.x - after.x,
		pinnedTopLeft.y - after.y,
		definitions,
	);
};

/**
 * Carry out a plan {@link planResize} has already cleared, then move the object back onto
 * the top-left it reported before, where the plan pinned one.
 */
const applyResize = (plan: ResizePlan, definitions: DocDefinitions): void => {
	const { object, pinnedTopLeft } = plan;
	if (plan.kind === "blockWidth") {
		if (plan.width !== undefined) {
			object.width = roundDocSize(plan.width);
		}
	} else {
		const { bounds, width, height } = plan;
		scaleObject(
			object,
			{ x: bounds.x, y: bounds.y },
			width / bounds.width,
			height / bounds.height,
			definitions,
		);
	}
	if (pinnedTopLeft !== null) {
		restoreReportedTopLeft(object, pinnedTopLeft, definitions);
	}
};

/**
 * Resize one object, keeping the top-left of the box `getObjectBounds` reports for it,
 * mutating `doc` in place.
 *
 * Geometry alone is scaled: stroke width and font size are styling and are left as they
 * are. A shape takes the size as its own extents before its rotation, scaled about its
 * untransformed box's top-left; a turned one is then moved so the box it reports starts
 * where it did. A group takes the size as the extents of the box it reports and scales
 * its children about that box's top-left, so their gaps scale with it; a child turned off
 * the world axes has its centre scaled and its own extents scaled along its own axes
 * (calcRotatedFrameScaleFactors). The group's own rotation is left
 * out, so for a turned group this departs from the canvas, which scales along the
 * group's axes. The box the group reports afterwards misses the size asked for when it
 * holds a child turned off the axes by other than a quarter turn, or one sized by its
 * content (a text, a table), whose centre alone moves. A block text (isBlockLayoutText)
 * has the width it wraps in rewritten and nothing else, its height following its content.
 * A frame type declaring no `resize` inside a group keeps its size and has its centre
 * moved (scaleObject).
 *
 * @param doc - Mutated in place
 * @param id - Id of the object to resize; must exist in the root tree
 * @param params - Target size; an omitted axis keeps its current extent. Both must be
 *   greater than 0
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 * @throws {@link DocOperationError} when the id is missing, names a connector or another
 *   object with no size of its own to set — a frame type declaring no `resize`, a
 *   `geometry: "point"` shape measured from its content — has a zero extent on an axis
 *   being resized or a box too large to be finite (an ellipse whose radius is past half
 *   the largest number), or when a requested extent is not greater than 0; for a block
 *   text, when a height is given
 */
export const resizeObject = (
	doc: CanvasDoc,
	id: string,
	params: ResizeObjectParams,
	definitions: DocDefinitions,
): void => {
	const { object } = requireObject(doc, id, definitions);
	applyResize(planResize(object, params, definitions), definitions);
};

/**
 * Ids of every object a group's scale reaches: its members, and through the groups among
 * them theirs; empty for any other object, another type holding children included, its
 * scale not reaching what it holds.
 */
const collectDescendantIds = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): string[] =>
	object.type === GroupFeatures.type
		? readChildren(object, definitions).flatMap((child) => [
				child.id,
				...collectDescendantIds(child, definitions),
			])
		: [];

/**
 * Refuse a batch naming a group together with an object inside it: the group's scale
 * already moves and scales the member, so a size of the member's own would be applied to a
 * box it no longer has.
 */
const rejectNestedResizeTargets = (
	objects: readonly ObjectRecord[],
	definitions: DocDefinitions,
): void => {
	const targetIds = new Set(objects.map(({ id }) => id));
	const nestedPairs = objects.flatMap((group) =>
		collectDescendantIds(group, definitions)
			.filter((memberId) => targetIds.has(memberId))
			.map((memberId) => `${memberId} (inside ${group.id})`),
	);
	if (nestedPairs.length > 0) {
		throw new DocOperationError(
			`${nestedPairs.join(", ")}: given together with a group holding it; resize the group or what it holds, not both`,
		);
	}
};

/** One object's new size in a {@link resizeObjects} call. */
export type ResizeObjectEntry = { id: string } & ResizeObjectParams;

/**
 * Resize several objects to sizes of their own, each read and kept in place as
 * {@link resizeObject} reads and keeps it, mutating `doc` in place.
 *
 * Every entry is planned against the document as it stood before the call, then all are
 * applied. A group and an object inside it (at any depth) cannot be named in the same call,
 * since scaling the group already moves and scales what it holds.
 *
 * @param doc - Mutated in place
 * @param entries - Target size per object, applied in the order given; an omitted axis
 *   keeps that object's current extent, and an entry naming neither axis leaves the object
 *   as it is. An id may appear only once. Each extent given must be greater than 0
 * @param definitions - Type table `features.geometry` is read from
 * @throws {@link DocOperationError} before touching the doc: naming every repeated id; for
 *   a missing id, naming every missing one at once; naming every object given together with
 *   a group holding it, and that group; for a size failure — a connector or
 *   other object with no size of its own to set (a frame type declaring no `resize`, a
 *   point shape), a zero extent on an axis being resized, a box too large to be finite,
 *   a requested extent not greater than 0, a height for a block text — identified as
 *   `entries[i] (id)`. One such entry rejects the whole batch
 */
export const resizeObjects = (
	doc: CanvasDoc,
	entries: readonly ResizeObjectEntry[],
	definitions: DocDefinitions,
): void => {
	// A repeated id would be scaled twice, the second time off the box it no longer has.
	rejectIds(
		findRepeatedIds(entries.map(({ id }) => id)),
		"given more than once; put both axes of one object in a single entry",
	);
	const locations = requireObjects(
		doc,
		entries.map(({ id }) => id),
		definitions,
	);
	rejectNestedResizeTargets(
		locations.map(({ object }) => object),
		definitions,
	);
	// Plan every object first: a mid-way failure would leave half the batch resized.
	const plans = locations.map(({ object }, index) => {
		try {
			return planResize(object, entries[index], definitions);
		} catch (error) {
			throw batchItemError("entries", index, object.id, error);
		}
	});
	for (const plan of plans) {
		applyResize(plan, definitions);
	}
};

/** Which way {@link setHeightMode} switches one shape's height. */
export type SetHeightModeParams =
	| {
			/** The height follows the text: it is dropped from the document. */
			mode: "auto";
	  }
	| {
			/** The height is the document's again, at the value given here. */
			mode: "fixed";
			/** Height in px to write; must be greater than 0. */
			height: number;
	  };

/** Reject a shape whose type has no height to switch, writing nothing. */
const requireAutoHeightType = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): void => {
	const definition = definitions.get(object.type);
	if (definition === undefined) {
		throw new DocOperationError(
			`${object.id} has unknown object type "${object.type}", so its height mode cannot be changed`,
		);
	}
	if (!supportsAutoHeight(definition)) {
		throw new DocOperationError(
			`${object.id} ("${object.type}") does not support a text-derived height; only box shapes holding one body of text inside their box, and not opted out of it, do`,
		);
	}
};

/**
 * Switch several objects between a height the document states and one that
 * follows their text, mutating `doc` in place.
 *
 * `"auto"` deletes the `height` field, which is how the format spells "size this
 * from the text" — the height is then derived on every read
 * (`calcAutoShapeHeight`) rather than stored. `"fixed"` writes the height given
 * back, which is the value the caller has just derived or the one a drag has just
 * settled on; the mode is one property of the document either way, so the two
 * directions are one op.
 *
 * Only a type whose box holds its text can be switched (`supportsAutoHeight`) —
 * a shape labelled outside its outline, one whose bands size themselves, and one
 * storing no height have nothing to derive from — and naming another is an error
 * rather than a skip, since the caller asked for a mode the shape cannot be in.
 * A type declaring no `resize` keeps the size it has, so a change to its height
 * is refused the way a stated size is (requireResizableObject): `"fixed"` always,
 * `"auto"` when the shape holds a height to drop. `"auto"` on one already
 * following its text writes nothing and passes.
 *
 * The shape's own top edge stays where it was — the frame's `topCenter` key point,
 * rotation and flips applied — so the height grows or shrinks from it, as the canvas's
 * switch does. A shape neither turned nor flipped vertically keeps its stored corner.
 *
 * @param doc - Mutated in place
 * @param ids - Ids to switch; all must exist in the root tree, and repeats are harmless (the second pass writes what the first did)
 * @param params - The mode shared by every id, with the height to write when it is `"fixed"`
 * @param definitions - Type table `features` and `textRegion` are read from
 * @throws {@link DocOperationError} before touching the doc: for a missing id, naming every
 *   missing one at once; for a `"fixed"` height not greater than 0; and for a type that
 *   cannot size itself from its text or, as above, declares no `resize`, identified as
 *   `ids[i] (id)`
 */
export const setHeightMode = (
	doc: CanvasDoc,
	ids: readonly string[],
	params: SetHeightModeParams,
	definitions: DocDefinitions,
): void => {
	if (params.mode === "fixed" && !(params.height > 0)) {
		throw new DocOperationError(
			`${params.height} is not a height: a fixed height must be greater than 0`,
		);
	}
	const locations = requireObjects(doc, ids, definitions);
	// Check every type first: a mid-way failure would leave half the batch switched.
	locations.forEach(({ object }, index) => {
		try {
			requireAutoHeightType(object, definitions);
			// "auto" on a shape holding no height writes nothing, so only a change to
			// the height a type never resized keeps is refused.
			if (params.mode === "fixed" || object.height !== undefined) {
				requireResizableObject(object, definitions);
			}
		} catch (error) {
			throw batchItemError("ids", index, object.id, error);
		}
	});
	for (const { object } of locations) {
		// Null where the stored corner is the top edge's left end under both readings of
		// it (getObjectBounds), the switch then having nothing to move.
		const frame = isTurnedOrFlippedVertically(object, definitions)
			? calcObjectTransformedFrame(object, definitions)
			: null;
		if (params.mode === "auto") {
			delete object.height;
		} else {
			object.height = roundDocSize(params.height);
		}
		if (frame !== null) {
			keepTopCenter(object, frame, definitions);
		}
	}
};

/** Whether the doc's own transform moves `object`'s top edge off its box's top (isOwnTopEdgeMovedOffBoxTop). */
const isTurnedOrFlippedVertically = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): boolean => {
	const features = definitions.get(object.type)?.features;
	return (
		features !== undefined &&
		readTransformFeatures(features).turnAndFlip &&
		isOwnTopEdgeMovedOffBoxTop(readDocTransform(object))
	);
};

/**
 * Re-place a rect whose height has just changed so its `topCenter` key point is where it
 * was in `frameBefore`, the box growing along its own downward axis.
 */
const keepTopCenter = (
	object: ObjectRecord,
	frameBefore: TransformedFrame,
	definitions: DocDefinitions,
): void => {
	const size = {
		width: frameBefore.width,
		height: readObjectHeight(object, definitions),
	};
	placeRectObjectCenter(
		object,
		calcFrameCenterFromTopCenter(
			calcFrameKeyPoint(frameBefore, "topCenter"),
			size,
			frameBefore,
		),
		size,
		definitions,
	);
};
