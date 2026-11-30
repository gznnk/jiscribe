import {
	type ObjectLocation,
	requireLocatedObject,
	requireObject,
} from "./objectAccess";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { isFlowObject } from "../../rules/tree/isFlowObject";
import { readChildren } from "../../rules/tree/readChildren";
import { DocOperationError } from "../errors";

/** A flow's location, with the array it stacks its children in to hand. */
export type FlowLocation = ObjectLocation & { children: ObjectDoc[] };

/**
 * Read `id` out of what locateObjects found as a flow, failing when it is missing or
 * something else — for an op that looks several flows up in one walk.
 *
 * @param locatedObjects - A locateObjects result whose walk looked for `id`
 * @throws {@link DocOperationError} when the id is missing or names another type
 */
export const requireLocatedFlow = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	id: string,
	definitions: DocDefinitions,
): FlowLocation => {
	const location = requireLocatedObject(locatedObjects, id);
	if (!isFlowObject(location.object, definitions)) {
		throw new DocOperationError(
			`${id} is "${location.object.type}", not a flow`,
		);
	}
	return { ...location, children: readChildren(location.object, definitions) };
};

/**
 * Read `id` as a flow, failing when it is something else.
 *
 * @throws {@link DocOperationError} when the id is missing or names another type
 */
export const requireFlow = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): FlowLocation =>
	requireLocatedFlow(
		new Map([[id, requireObject(doc, id, definitions)]]),
		id,
		definitions,
	);

/**
 * Check `index` as a position in a list of `length` entries, an insertion point
 * included.
 *
 * @param index - The position asked for; undefined means the end
 * @returns The position to insert at
 * @throws {@link DocOperationError} for anything but a whole number from 0 to `length`
 */
export const requireFlowIndex = (
	index: number | undefined,
	length: number,
): number => {
	if (index === undefined) {
		return length;
	}
	if (!Number.isInteger(index) || index < 0 || index > length) {
		throw new DocOperationError(
			`index must be a whole number from 0 to ${length}, got ${String(index)}`,
		);
	}
	return index;
};
