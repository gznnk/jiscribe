import { isFreeEndpointRef, type EndpointRef } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";

import { moveObjectTree } from "./moveObjectTree";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../states/objects/connector/ConnectorState";
import type { ObjectBehaviorRegistry } from "../../gestures/registry/ObjectBehaviorRegistry";

/**
 * Translates a free endpoint's absolute point by the offset. Owned endpoints follow
 * their (already offset) owning shape, so they are returned unchanged.
 */
const offsetFreeEndpoint = (ref: EndpointRef, offset: Point): EndpointRef => {
	if (!isFreeEndpointRef(ref)) {
		return ref;
	}
	return {
		...ref,
		anchor: {
			...ref.anchor,
			point: {
				x: ref.anchor.point.x + offset.x,
				y: ref.anchor.point.y + offset.y,
			},
		},
	};
};

/**
 * Moves top-level elements that are taken out of their document as a whole
 * (copied, or put into another one), so that the drawing they make stays
 * congruent: a shape with its descendants (moveObjectTree), and a connector's
 * free ends and waypoints, which hold absolute coordinates. An owned end follows
 * its shape. A move within one document (moveSelection) leaves connectors alone.
 *
 * @param topLevelIds - The elements to move, shapes and connectors mixed; none
 *   may be a descendant of another, and one `objects` does not hold is passed over
 * @param objects - Holds the elements and their descendants; written to, each
 *   moved object replaced by a new one
 * @param offset - Added to every position, in the elements' own coordinates
 * @param objectBehavior - The canvas's object behavior registry (per-shape
 *   moveByDelta)
 */
export const translateTopLevelObjects = (
	topLevelIds: readonly string[],
	objects: Record<string, ObjectState>,
	offset: Point,
	objectBehavior: ObjectBehaviorRegistry,
): void => {
	for (const id of topLevelIds) {
		const object = objects[id];
		if (object?.type !== "connector") {
			moveObjectTree(id, objects, objects, offset, objectBehavior);
			continue;
		}
		const connector = object as ConnectorState;
		objects[id] = {
			...connector,
			source: offsetFreeEndpoint(connector.source, offset),
			target: offsetFreeEndpoint(connector.target, offset),
			points: connector.points.map((point) => ({
				x: point.x + offset.x,
				y: point.y + offset.y,
			})),
		} as ConnectorState;
	}
};
