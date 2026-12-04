import type { Point } from "@jiscribe/geometry";

import { DocOperationError } from "./errors";
import { batchItemError } from "./utils/batchErrors";
import { collectFlowMembers, isFlowObject } from "./utils/flowMembers";
import {
	type ObjectLocation,
	rejectIds,
	requireObject,
	requireObjects,
} from "./utils/objectAccess";
import { rotateObject } from "./utils/objectGeometry";
import { requireRotationDegrees } from "./utils/transformFields";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import { GroupFeatures } from "../model/objects/primitives/GroupDoc";
import { isUnturnableFrame } from "../model/objects/types/TransformFeatures";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import { requirePolyPoints } from "./utils/polyFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import { isFittedToFlowWidth } from "../rules/flow/flowPlacement";
import { readChildren } from "../rules/tree/readChildren";

/** A poly shape cleared for reshaping, with the vertex list the doc is to own. */
type PointsPlan = { object: ObjectRecord; points: Point[] };

/** Resolve one shape and check the vertices meant for it, writing nothing. */
const planPoints = (
	doc: CanvasDoc,
	id: string,
	points: readonly Point[],
	definitions: DocDefinitions,
): PointsPlan => {
	const { object } = requireObject(doc, id, definitions);
	if (isConnectorObject(object)) {
		throw new DocOperationError(
			`${id} is a connector: its points are the route's waypoints, so change them with updateConnector`,
		);
	}
	const definition = definitions.get(object.type);
	if (definition === undefined) {
		throw new DocOperationError(
			`${id} has unknown object type "${object.type}", so its vertices cannot be checked`,
		);
	}
	return { object, points: requirePolyPoints(id, points, definition) };
};

/**
 * Replace the vertices of one poly shape, mutating `doc` in place.
 *
 * The whole outline is given at once — there is no way to nudge a single vertex — so the
 * shape moves and resizes with it: a poly shape has no `x`/`y`/`width`/`height` of its own,
 * and its bounding box is whatever the vertices span.
 *
 * @param doc - Mutated in place
 * @param id - Id of the shape to reshape; must exist and be a polygon or a polyline
 * @param points - Vertices in world coordinates (the same space `addObject`'s `x`/`y` are in),
 *   in drawing order; at least 2, and at least 3 for a polygon
 * @param definitions - Type table `features.geometry` is read from
 * @throws {@link DocOperationError} when the id is missing, when it names a connector — whose
 *   `points` are route waypoints, so `updateConnector` owns them — when the type is not built
 *   from vertices, or when the vertices are too few or not finite
 */
export const setPoints = (
	doc: CanvasDoc,
	id: string,
	points: readonly Point[],
	definitions: DocDefinitions,
): void => {
	const plan = planPoints(doc, id, points, definitions);
	plan.object.points = plan.points;
};

/** One shape's new vertices in a {@link setPointsMany} call. */
export type SetPointsEntry = { id: string; points: readonly Point[] };

/**
 * Replace the vertices of several poly shapes, mutating `doc` in place.
 *
 * Each shape gets an outline of its own, and takes the position and size those vertices span
 * — a poly shape has no `x`/`y`/`width`/`height` to keep. The name is `setPointsMany` rather
 * than `setPoints` because the singular op already owns that name.
 *
 * @param doc - Mutated in place
 * @param entries - Vertices per shape, applied in the order given, each list in world
 *   coordinates and drawing order; a repeated id ends up with its last entry's outline
 * @param definitions - Type table `features.geometry` is read from
 * @throws {@link DocOperationError} before touching the doc, identified as `entries[i] (id)`:
 *   when an id is missing, names a connector — whose `points` are route waypoints, so
 *   `updateConnector` owns them — names a type not built from vertices, or comes with too
 *   few or non-finite vertices
 */
export const setPointsMany = (
	doc: CanvasDoc,
	entries: readonly SetPointsEntry[],
	definitions: DocDefinitions,
): void => {
	// Check every outline first: a mid-way failure would leave half the batch reshaped.
	const plans = entries.map(({ id, points }, index) => {
		try {
			return planPoints(doc, id, points, definitions);
		} catch (error) {
			throw batchItemError("entries", index, id, error);
		}
	});
	for (const { object, points } of plans) {
		object.points = points;
	}
};

export type SetRotationResult = {
	/** Ids whose object took the angle. */
	rotatedIds: string[];
	/** Ids left as they were, their type having no rotation of its own or never being turned. */
	ignoredIds: string[];
};

/**
 * What a group's turn reaches (planGroupMemberTurns): its members, and through the groups
 * among them theirs; `[]` for any other object, another type holding children included.
 */
const readTurnedMembers = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): ObjectRecord[] =>
	object.type === GroupFeatures.type ? readChildren(object, definitions) : [];

/**
 * The ids in `ids` a group `locations` also holds turns with it (readTurnedMembers), in
 * the order given.
 */
const findNamedDescendants = (
	locations: readonly ObjectLocation[],
	ids: readonly string[],
	definitions: DocDefinitions,
): string[] => {
	const descendantIds = new Set<string>();
	const visit = (object: ObjectRecord): void => {
		for (const child of readTurnedMembers(object, definitions)) {
			descendantIds.add(child.id);
			visit(child);
		}
	};
	for (const { object } of locations) {
		visit(object);
	}
	return [...new Set(ids)].filter((id) => descendantIds.has(id));
};

/**
 * Each group in `locations` whose turn reaches (readTurnedMembers) an object of a type
 * `definitions` does not know, paired with the first such object in drawing order.
 */
const findUnknownGroupMembers = (
	locations: readonly ObjectLocation[],
	definitions: DocDefinitions,
): { groupId: string; member: ObjectRecord }[] => {
	const findUnknown = (object: ObjectRecord): ObjectRecord | undefined => {
		for (const child of readTurnedMembers(object, definitions)) {
			const found = definitions.has(child.type) ? findUnknown(child) : child;
			if (found !== undefined) {
				return found;
			}
		}
		return undefined;
	};
	return locations.flatMap(({ object }) => {
		const member = findUnknown(object);
		return member === undefined ? [] : [{ groupId: object.id, member }];
	});
};

/**
 * Each group in `locations` whose turn reaches (readTurnedMembers) an object of a frame
 * type never turned (isUnturnableFrame), paired with the first such object in drawing
 * order. Turning the group would orbit that object's centre while its angle stays.
 */
const findUnturnableGroupMembers = (
	locations: readonly ObjectLocation[],
	definitions: DocDefinitions,
): { groupId: string; member: ObjectRecord }[] => {
	const findUnturnable = (object: ObjectRecord): ObjectRecord | undefined => {
		for (const child of readTurnedMembers(object, definitions)) {
			const definition = definitions.get(child.type);
			const found =
				definition !== undefined && isUnturnableFrame(definition.features)
					? child
					: findUnturnable(child);
			if (found !== undefined) {
				return found;
			}
		}
		return undefined;
	};
	return locations.flatMap(({ object }) => {
		const member = findUnturnable(object);
		return member === undefined ? [] : [{ groupId: object.id, member }];
	});
};

/**
 * Turn several objects to the same angle, mutating `doc` in place.
 *
 * The shape turns about its own centre and keeps that centre, so a rotated object still
 * measures the same untransformed bounding box to `getCombinedBounds` and still moves by the
 * placement ops. A `geometry: "point"` type (text, say) stores the corner its rotation draws
 * on top-left, so its `x`/`y` are rewritten for that centre to stay. A type that cannot be
 * turned — one without `turnAndFlip` (ObjectFeatures.transform): a polygon, a polyline,
 * a frame never turned such as the table — is skipped rather than written, the way {@link import("./style").setStyle} skips
 * a property a type has no place for, and every such id is reported.
 *
 * A group turns as the canvas turns a group selected on its own: its members turn by the
 * difference between its new angle and its old one, about the centre of the frame the
 * canvas fits around them, each member's own angle growing by the same difference, and
 * the group's `rotation` takes the new angle rounded to the canvas's precision. A
 * connector joined to a member keeps its waypoints, as it does when the member is moved.
 * Several groups each turn about their own centre. A group holding, at any depth, an
 * object of a type this build does not know, or of a frame type never turned
 * (isUnturnableFrame), is refused rather than turned without it. A polygon or a polyline
 * it holds turns by its points. A flow, and a text a flow holds, are refused: the flow
 * lays them out unturned (layoutFlows).
 *
 * @param doc - Mutated in place
 * @param ids - Ids to turn; all must exist in the root tree, and a duplicate id is reported
 *   twice. A group and an object inside it cannot both be named, since the result would
 *   depend on which turns first
 * @param rotation - Clockwise degrees on screen, where y grows downwards; normalized to
 *   [0, 360), so -90 and 270 are the same angle and 0 clears the rotation
 * @param definitions - Type table `features.transform` and `features.geometry` are read from
 * @returns Which ids were turned, and which were left alone for having no rotation. A group's
 *   members are not listed, only the group
 * @throws {@link DocOperationError} for an angle that is not finite, naming every id that
 *   was not found, naming every id inside a group also named, and naming each group
 *   holding an object of an unknown type, or of a type never turned, together with that
 *   object, naming every flow, and naming every text a flow holds directly — in each
 *   case before anything is written
 */
export const setRotation = (
	doc: CanvasDoc,
	ids: readonly string[],
	rotation: number,
	definitions: DocDefinitions,
): SetRotationResult => {
	const degrees = requireRotationDegrees(rotation);
	const locations = requireObjects(doc, ids, definitions);
	rejectIds(
		findNamedDescendants(locations, ids, definitions),
		"sits inside a group also named, which turns everything it holds: name the group or what it holds, not both",
	);
	rejectIds(
		[
			...new Set(
				locations
					.filter(({ object }) => isFlowObject(object, definitions))
					.map(({ object }) => object.id),
			),
		],
		"is a flow, which is never turned",
	);
	const flowMembers = collectFlowMembers(doc, definitions);
	rejectIds(
		[
			...new Set(
				locations
					.filter(
						({ object }) =>
							flowMembers.childIds.has(object.id) &&
							isFittedToFlowWidth(object),
					)
					.map(({ object }) => object.id),
			),
		],
		"is a text a flow holds, which the flow lays out unturned",
	);
	const unknownMembers = findUnknownGroupMembers(locations, definitions);
	if (unknownMembers.length > 0) {
		throw new DocOperationError(
			`${unknownMembers
				.map(
					({ groupId, member }) =>
						`${groupId} holds ${member.id} ("${member.type}")`,
				)
				.join(
					", ",
				)}: a type this build does not know cannot be turned, so neither can a group holding it`,
		);
	}
	const unturnableMembers = findUnturnableGroupMembers(locations, definitions);
	if (unturnableMembers.length > 0) {
		throw new DocOperationError(
			`${unturnableMembers
				.map(
					({ groupId, member }) =>
						`${groupId} holds ${member.id} ("${member.type}")`,
				)
				.join(
					", ",
				)}: that type is never turned or flipped, so neither is a group holding it`,
		);
	}
	const result: SetRotationResult = { rotatedIds: [], ignoredIds: [] };

	for (const { object } of locations) {
		if (rotateObject(object, degrees, definitions)) {
			result.rotatedIds.push(object.id);
		} else {
			result.ignoredIds.push(object.id);
		}
	}
	return result;
};
