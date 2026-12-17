import type { Rect } from "@jiscribe/geometry";

import { DocOperationError } from "./errors";
import {
	findNestedIds,
	findRepeatedIds,
	rejectIds,
	requireObjects,
} from "./utils/objectAccess";
import {
	requireObjectOccupiedBounds,
	translateObject,
} from "./utils/objectGeometry";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import {
	type AlignEdge,
	calcAlignDeltas,
	calcDistributeDeltas,
	type DistributeAxis,
	isHorizontalAlignEdge,
} from "../rules/geometry/arrangeDeltas";

type MeasuredObject = { object: ObjectRecord; bounds: Rect };

/**
 * The objects that move as one block each, measured up front so a call that cannot
 * be carried out changes nothing. An id inside another listed id moves only with
 * that ancestor, so it is neither measured nor moved on its own.
 */
const measureUnits = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
	minimumCount: number,
	operation: string,
): MeasuredObject[] => {
	// A repeated id would be moved twice, the second time off a box it no longer has.
	rejectIds(findRepeatedIds(ids), "given more than once");
	if (ids.length < minimumCount) {
		throw new DocOperationError(
			`${operation} needs at least ${minimumCount} objects, got ${ids.length}`,
		);
	}
	const locations = requireObjects(doc, ids, definitions);
	const listedAncestorByNestedId = findNestedIds(doc, ids, definitions);
	const units = locations.filter(
		({ object }) => !listedAncestorByNestedId.has(object.id),
	);
	if (units.length < minimumCount) {
		const nestings = ids
			.filter((id) => listedAncestorByNestedId.has(id))
			.map(
				(id) =>
					`${id} is inside ${listedAncestorByNestedId.get(id)}, which is listed too`,
			);
		throw new DocOperationError(
			`${operation} needs at least ${minimumCount} objects that move on their own, got ${units.length}: ${nestings.join("; ")}`,
		);
	}
	return units.map(({ object }) => ({
		object,
		bounds: requireObjectOccupiedBounds(object, definitions),
	}));
};

/** Move each unit along one axis by its own delta. */
const translateUnits = (
	units: readonly MeasuredObject[],
	deltas: readonly number[],
	isHorizontal: boolean,
	definitions: DocDefinitions,
): void => {
	units.forEach(({ object }, index) => {
		translateObject(
			object,
			isHorizontal ? deltas[index] : 0,
			isHorizontal ? 0 : deltas[index],
			definitions,
		);
	});
};

/**
 * Line objects up on one edge of their combined bounding box, mutating `doc` in place.
 *
 * Only the axis the edge belongs to moves: aligning to "left" changes x and leaves y alone.
 * The selection as a whole stays where it is, because the target is taken from its own
 * extent rather than from any one object. Each object is measured by the box it occupies
 * as drawn, rotation included (getObjectOccupiedBounds), and one inside another listed
 * object moves only with that one.
 *
 * @param doc - Mutated in place
 * @param ids - Ids to align; at least 2, each once, all existing and all positionable, and
 *   at least 2 of them not inside another listed id
 * @param edge - Edge or midline to line up on
 * @param definitions - Type table `features.geometry` is read from
 * @throws {@link DocOperationError} for a repeated id, fewer than 2 ids, an id that is
 *   missing, fewer than 2 left once the ids inside another listed id are set aside, or one
 *   that has no position of its own (a connector) — before anything is moved
 */
export const alignObjects = (
	doc: CanvasDoc,
	ids: readonly string[],
	edge: AlignEdge,
	definitions: DocDefinitions,
): void => {
	const units = measureUnits(doc, ids, definitions, 2, "align");
	translateUnits(
		units,
		calcAlignDeltas(
			units.map(({ bounds }) => bounds),
			edge,
		),
		isHorizontalAlignEdge(edge),
		definitions,
	);
};

/**
 * Spread objects along one axis with equal gaps, mutating `doc` in place.
 *
 * The objects are taken in the order of their leading edge (left, or top) along that axis,
 * a tie keeping the order of `ids`, and the first one never moves. With `spacing` omitted
 * the first and the last in that order stay put and everything between them is spaced
 * evenly — the usual "distribute" — which needs at least 3 objects; with `spacing` given
 * the gaps are set to it and the row grows or shrinks to the right (or downwards). Each
 * object is measured by the box it occupies as drawn, rotation included
 * (getObjectOccupiedBounds), and one inside another listed object moves only with that one.
 *
 * @param doc - Mutated in place
 * @param ids - Ids to spread; each once, all existing and all positionable
 * @param axis - "horizontal" spreads along x and leaves y alone; "vertical" the reverse
 * @param spacing - Gap in px between one object's trailing edge and the next one's leading
 *   edge. Omitted divides the space the selection already occupies; 0 butts them together,
 *   and a negative value overlaps them
 * @param definitions - Type table `features.geometry` is read from
 * @throws {@link DocOperationError} for a repeated id, too few ids (2 with `spacing`, 3
 *   without) before or after the ids inside another listed id are set aside, an id that is
 *   missing, or one that has no position of its own — before anything is moved
 */
export const distributeObjects = (
	doc: CanvasDoc,
	ids: readonly string[],
	axis: DistributeAxis,
	spacing: number | undefined,
	definitions: DocDefinitions,
): void => {
	const units = measureUnits(
		doc,
		ids,
		definitions,
		spacing === undefined ? 3 : 2,
		"distribute",
	);
	translateUnits(
		units,
		calcDistributeDeltas(
			units.map(({ bounds }) => bounds),
			axis,
			spacing,
		),
		axis === "horizontal",
		definitions,
	);
};
