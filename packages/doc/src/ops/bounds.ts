import type { Rect } from "@jiscribe/geometry";

import { requireObject, requireObjects } from "./utils/objectAccess";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import { unionBounds } from "../rules/geometry/objectBounds";
import { getObjectOccupiedBounds } from "../rules/geometry/objectOccupiedBounds";
import { roundDocRect } from "../rules/rounding/roundDocNumbers";

/**
 * Axis-aligned box one object occupies as drawn, in world coordinates and top-left form —
 * the position `setPosition` takes, so handing it back leaves the object where it is. A
 * turned object is measured by the box around its turned frame, which for a turned ellipse
 * or diamond is larger than its outline; its stored `x` / `y`, the form `addObject` takes,
 * then differ from this box. A group is the union of what it holds, each member turned by
 * its own rotation and the group's own left out.
 *
 * @param doc - Searched but not modified
 * @param id - Id to measure, looked up anywhere in the tree; unlike the null return, a
 *   missing id is an error
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 * @returns The box, each number rounded as the doc stores coordinates (roundDocRect), or null
 *   for an object that cannot be measured: a connector (it follows the objects it joins), a
 *   group holding nothing, and a type this instance does not know
 * @throws {@link DocOperationError} when no object carries the id
 */
export const getObjectBounds = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): Rect | null => {
	const bounds = getObjectOccupiedBounds(
		requireObject(doc, id, definitions).object,
		definitions,
	);
	return bounds === null ? null : roundDocRect(bounds);
};

/**
 * Smallest axis-aligned box containing several objects, in world coordinates — where a
 * caller places new content beside what is already there. Each object is measured as
 * {@link getObjectBounds} measures it, rotation included.
 *
 * @param doc - Searched but not modified
 * @param ids - Ids to measure, each looked up anywhere in the tree; undefined measures
 *   every object in `doc.root`. Ids that contribute nothing are simply skipped, so a
 *   selection of connectors alone yields null rather than an error
 * @param definitions - Type table `features.geometry` and `features.transform` are read from
 * @returns The union box, rounded once as {@link getObjectBounds} rounds, or null when
 *   nothing contributed: an empty doc, or objects that {@link getObjectBounds} cannot
 *   measure (connectors, empty groups, unknown types)
 * @throws {@link DocOperationError} naming every id in `ids` that was not found
 */
export const getCombinedBounds = (
	doc: CanvasDoc,
	ids: readonly string[] | undefined,
	definitions: DocDefinitions,
): Rect | null => {
	const targets =
		ids === undefined
			? (doc.root as ObjectRecord[])
			: requireObjects(doc, ids, definitions).map(({ object }) => object);
	// Rounded after the union: rounding each box first lets right - left put a tail back.
	const bounds = unionBounds(
		targets.flatMap((object) => {
			const objectBounds = getObjectOccupiedBounds(object, definitions);
			return objectBounds === null ? [] : [objectBounds];
		}),
	);
	return bounds === null ? null : roundDocRect(bounds);
};
