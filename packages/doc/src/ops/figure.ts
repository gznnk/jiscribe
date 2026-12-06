import { DocOperationError } from "./errors";
import { collectFlowMembers, isFlowObject } from "./utils/flowMembers";
import {
	findRepeatedIds,
	type ObjectLocation,
	rejectIds,
	requireObject,
	requireObjects,
} from "./utils/objectAccess";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { DocDefinitions } from "../plugin/DocDefinitions";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import { isFigureContentType, isFigureDoc } from "../rules/flow/flowPlacement";
import { holdsChildren } from "../rules/tree/holdsChildren";
import { readChildren } from "../rules/tree/readChildren";

/** Read `id` as a figure, with the array it holds its objects in to hand. */
const requireFigure = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): ObjectDoc[] => {
	const { object } = requireObject(doc, id, definitions);
	if (
		!isFigureDoc(object) ||
		!holdsChildren(definitions.get(object.type)?.features)
	) {
		throw new DocOperationError(`${id} is "${object.type}", not a figure`);
	}
	return readChildren(object, definitions);
};

/**
 * Put objects into a figure, mutating `doc` in place. They are appended to what the
 * figure holds in the order given, drawn on top of it, each keeping its world place:
 * nothing moves on the canvas, so one lying outside the figure's box stays there until
 * it is moved.
 *
 * @param doc - Mutated in place
 * @param figureId - The figure to put them in; must exist and be a figure
 * @param ids - The objects, each at most once, each sitting directly at the root or
 *   directly in another figure; a group moves whole. Refused: a connector, a flow, a
 *   figure, a flow's own text (removeFromFlow takes it out first), an object a group
 *   holds wherever the group sits (removeObjectsFromGroup takes it out first), and one
 *   already directly in this figure. An empty list moves nothing
 * @param definitions - Type table `features.children` is read from
 * @throws {@link DocOperationError} before anything moves: for a figure id that is
 *   missing or not a figure, a repeated id, an id that is missing, and each refusal above
 */
export const placeInFigure = (
	doc: CanvasDoc,
	figureId: string,
	ids: readonly string[],
	definitions: DocDefinitions,
): void => {
	const figureChildren = requireFigure(doc, figureId, definitions);
	rejectIds(findRepeatedIds(ids), "given more than once");
	const locations = requireObjects(doc, ids, definitions);
	const flowMembers = collectFlowMembers(doc, definitions);
	const idsWhere = (
		isRefused: (location: ObjectLocation) => boolean,
	): string[] => locations.filter(isRefused).map(({ object }) => object.id);
	const isDirectlyInFigure = ({
		object,
		siblings,
	}: ObjectLocation): boolean => {
		const figure = flowMembers.figureByContentId.get(object.id);
		return (
			figure !== undefined && siblings === readChildren(figure, definitions)
		);
	};

	rejectIds(
		idsWhere(({ object }) => isConnectorObject(object)),
		"a connector follows the objects it joins and stays at the top level",
	);
	rejectIds(
		idsWhere(({ object }) => isFlowObject(object, definitions)),
		"is a flow, which sits at the top level and cannot go into a figure",
	);
	rejectIds(
		idsWhere(({ object }) => isFigureDoc(object)),
		"is a figure, which sits directly in a flow and cannot go into a figure",
	);
	// Any other type the rule the canvas shares leaves out, with no wording of its own.
	rejectIds(
		idsWhere(({ object }) => !isFigureContentType(object)),
		"is of a type a figure does not hold",
	);
	rejectIds(
		idsWhere(({ object }) => flowMembers.childIds.has(object.id)),
		"sits directly in a flow: take it out with remove_from_flow first",
	);
	rejectIds(
		idsWhere(({ siblings }) => siblings === figureChildren),
		`already sits directly in ${figureId}`,
	);
	rejectIds(
		idsWhere(
			(location) =>
				location.siblings !== doc.root && !isDirectlyInFigure(location),
		),
		"sits in a group: take it out with remove_from_group first",
	);

	// Spliced by identity, since taking one out shifts the others' indexes.
	for (const { object, siblings } of locations) {
		siblings.splice(siblings.indexOf(object), 1);
	}
	figureChildren.push(...locations.map(({ object }) => object));
};

/**
 * Take objects that sit directly in a figure out to the root, mutating `doc` in place:
 * each goes to the end of `doc.root`, drawn over everything, in the order given,
 * keeping its world place. The figure keeps its height.
 *
 * @param doc - Mutated in place
 * @param ids - Objects a figure holds directly, each at most once; they may come from
 *   different figures. One a group inside a figure holds is refused
 *   (removeObjectsFromGroup leaves it in the figure), and so is one in no figure. An
 *   empty list moves nothing
 * @param definitions - Type table `features.children` is read from
 * @throws {@link DocOperationError} before anything moves: for a repeated id, an id that
 *   is missing, and each refusal above
 */
export const removeFromFigure = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): void => {
	rejectIds(findRepeatedIds(ids), "given more than once");
	const locations = requireObjects(doc, ids, definitions);
	const { figureByContentId } = collectFlowMembers(doc, definitions);
	const idsWhere = (
		isRefused: (location: ObjectLocation) => boolean,
	): string[] => locations.filter(isRefused).map(({ object }) => object.id);

	rejectIds(
		idsWhere(({ object }) => !figureByContentId.has(object.id)),
		"is in no figure, so there is no figure to take it out of",
	);
	rejectIds(
		idsWhere(
			({ object, siblings }) =>
				siblings !==
				readChildren(
					figureByContentId.get(object.id) as ObjectDoc,
					definitions,
				),
		),
		"sits in a group inside a figure: remove_from_group takes it out of the group, leaving it in the figure",
	);

	for (const { object, siblings } of locations) {
		siblings.splice(siblings.indexOf(object), 1);
	}
	doc.root.push(...locations.map(({ object }) => object));
};
