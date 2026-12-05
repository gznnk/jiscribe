import type { Rect } from "@jiscribe/geometry";

import { DocOperationError } from "./errors";
import {
	collectFlowMembers,
	FLOW_SOURCE_REASON,
	holdsSourceText,
	isFlowObject,
} from "./utils/flowMembers";
import {
	findRepeatedIds,
	type ObjectLocation,
	rejectIds,
	requireObject,
	requireObjects,
} from "./utils/objectAccess";
import { readObjectText } from "./utils/textFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../plugin/DocDefinitions";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import { isFigureDoc } from "../rules/flow/flowPlacement";
import { readFlowFrame } from "../rules/flow/readFlowFrame";
import { calcObjectRotatedBounds } from "../rules/geometry/calcObjectRotatedBounds";
import {
	roundObjectPlace,
	translateObject,
} from "../rules/geometry/translateObject";
import { roundDocCoordinate } from "../rules/rounding/roundDocNumbers";
import { readChildren } from "../rules/tree/readChildren";

/** How many characters of a child's text {@link getFlowOutline} reports before cutting it. */
export const FLOW_OUTLINE_TEXT_LENGTH = 80;

/** Read `id` as a flow, with the array it stacks its children in to hand. */
const requireFlow = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): { object: ObjectRecord; children: ObjectDoc[] } => {
	const { object } = requireObject(doc, id, definitions);
	if (!isFlowObject(object, definitions)) {
		throw new DocOperationError(`${id} is "${object.type}", not a flow`);
	}
	return { object, children: readChildren(object, definitions) };
};

/**
 * Check `index` as a place among `length` children, past the last included.
 *
 * @param index - The place asked for; undefined means after the last child
 * @returns The place to insert at
 * @throws {@link DocOperationError} for anything but a whole number from 0 to `length`
 */
const requireFlowIndex = (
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

/**
 * Put objects into a flow, or move a flow's children to another place in it, mutating
 * `doc` in place. They go in together, in the order given, from `index` on.
 *
 * An object from outside the flow — the root, or another flow — is moved across, with
 * what it holds, so its box (measured with its rotation applied, as the flow stacks it)
 * starts at the flow's inner left edge; one already in the flow keeps its x. No y is
 * written, and the flow is not laid out: the host's layoutFlows stacks them.
 *
 * @param doc - Mutated in place
 * @param flowId - The flow to put them in; must exist and be a flow
 * @param ids - The objects, in the order they are to be stacked in, each at most once.
 *   Each sits at the root, directly in this flow or directly in another; a connector, a
 *   flow, an object a group or a figure holds, one holding a body drawn from source at
 *   any depth outside a figure, and one from outside this flow with no box to stack it
 *   by (a type this instance does not know) are refused. A figure sits at the root only
 *   on its way into a flow, made there by addObject. An empty list moves nothing
 * @param index - Where the first of them goes, 0 being the top, counted among the flow's
 *   children once the ones named here are taken out of it; undefined puts them after
 *   the last
 * @param definitions - Type table the boxes and `features.children` / `features.text` are
 *   read from
 * @throws {@link DocOperationError} before anything moves: for a flow id that is missing
 *   or not a flow, a repeated id, an id that is missing, each refusal above, and an index
 *   that is not a whole number from 0 to the number of children the flow keeps
 */
export const placeInFlow = (
	doc: CanvasDoc,
	flowId: string,
	ids: readonly string[],
	index: number | undefined,
	definitions: DocDefinitions,
): void => {
	const flow = requireFlow(doc, flowId, definitions);
	rejectIds(findRepeatedIds(ids), "given more than once");
	const locations = requireObjects(doc, ids, definitions);
	const idsWhere = (
		isRefused: (location: ObjectLocation) => boolean,
	): string[] => locations.filter(isRefused).map(({ object }) => object.id);

	rejectIds(
		idsWhere(({ object }) => isConnectorObject(object)),
		"a connector follows the objects it joins and cannot be stacked in a flow",
	);
	rejectIds(
		idsWhere(({ object }) => isFlowObject(object, definitions)),
		"is a flow, which sits at the root and cannot be stacked in a flow",
	);
	const flowMembers = collectFlowMembers(doc, definitions);
	const isNested = ({ object, siblings }: ObjectLocation): boolean =>
		siblings !== doc.root && !flowMembers.childIds.has(object.id);
	rejectIds(
		idsWhere(
			(location) =>
				isNested(location) &&
				flowMembers.figureMemberIds.has(location.object.id),
		),
		"sits in a figure, whose shapes stay in it",
	);
	rejectIds(
		idsWhere(isNested),
		"sits in a group: take it out of the group first",
	);
	rejectIds(
		idsWhere(({ object }) => holdsSourceText(object, definitions)),
		FLOW_SOURCE_REASON,
	);
	const arrivals = locations
		.filter(({ siblings }) => siblings !== flow.children)
		.map(({ object }) => ({
			object,
			box: calcObjectRotatedBounds(object, definitions),
		}));
	rejectIds(
		arrivals.filter(({ box }) => box === null).map(({ object }) => object.id),
		"has no box a flow could stack it by",
	);
	const movedObjects = new Set<ObjectDoc>(
		locations.map(({ object }) => object),
	);
	const insertIndex = requireFlowIndex(
		index,
		flow.children.filter((child) => !movedObjects.has(child)).length,
	);

	const frame = readFlowFrame(flow.object);
	const innerLeft = frame.x + frame.padding;
	for (const { object, box } of arrivals) {
		translateObject(
			object,
			roundDocCoordinate(innerLeft - (box as Rect).x),
			0,
			definitions,
		);
		roundObjectPlace(object, definitions);
	}
	// Spliced by identity, since taking one out shifts the others' indexes.
	for (const { object, siblings } of locations) {
		siblings.splice(siblings.indexOf(object), 1);
	}
	flow.children.splice(
		insertIndex,
		0,
		...locations.map(({ object }) => object),
	);
};

/**
 * Take children out of their flows, mutating `doc` in place: each goes to the end of
 * `doc.root`, drawn over everything, in the order given, and the flow closes up behind
 * them once the host lays it out. Nothing moves on the canvas: each keeps the place it
 * was stacked at, and a text keeps the block layout and the width the flow gave it.
 *
 * Expects a document laid out (layoutFlows), as a host reads one: the place an object
 * keeps is the one the document holds, which before laying out need not be where the
 * flow draws it.
 *
 * @param doc - Mutated in place
 * @param ids - A flow's own children, each at most once; they may come from different
 *   flows. What a group in a flow holds is no flow's child, and leaves its group with
 *   removeObjectsFromGroup instead. A figure is refused, sitting nowhere but in a flow.
 *   An empty list moves nothing
 * @param definitions - Type table `features.children` is read from
 * @throws {@link DocOperationError} before anything moves: for a repeated id, an id that is
 *   missing, one no flow holds directly, and a figure
 */
export const removeFromFlow = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): void => {
	rejectIds(findRepeatedIds(ids), "given more than once");
	const locations = requireObjects(doc, ids, definitions);
	const flowChildIds = collectFlowMembers(doc, definitions).childIds;
	rejectIds(
		ids.filter((id) => !flowChildIds.has(id)),
		"is not a flow's own child, so there is no flow to take it out of; what a group holds leaves its group instead",
	);
	rejectIds(
		locations
			.filter(({ object }) => isFigureDoc(object))
			.map(({ object }) => object.id),
		"is a figure, which sits in nothing but a flow: put it in another flow, or delete it",
	);
	for (const { object, siblings } of locations) {
		siblings.splice(siblings.indexOf(object), 1);
	}
	doc.root.push(...locations.map(({ object }) => object));
};

/** What {@link getFlowOutline} reports about one child of a flow. */
export type FlowChildSummary = {
	/** The child's id. */
	id: string;
	/** Its type name, as `addObject` takes it. */
	type: string;
	/**
	 * The box the flow stacks it by, in world px, its rotation applied; null for a type
	 * this instance does not know, which the flow stacks as taking no room.
	 */
	bounds: Rect | null;
	/**
	 * The start of its text as plain characters, as `getText` reads it: the first
	 * {@link FLOW_OUTLINE_TEXT_LENGTH} characters, followed by "…" when there are more.
	 * Null for a type holding no text
	 * (a group included) and one this instance does not know.
	 */
	text: string | null;
};

/** The first {@link FLOW_OUTLINE_TEXT_LENGTH} characters of `text`, "…" marking a cut. */
const cutOutlineText = (text: string): string => {
	const characters = Array.from(text);
	return characters.length <= FLOW_OUTLINE_TEXT_LENGTH
		? text
		: `${characters.slice(0, FLOW_OUTLINE_TEXT_LENGTH).join("")}…`;
};

/**
 * Read what a flow stacks, top to bottom: the outline to find the paragraph or figure to
 * change in a long column without reading the whole document.
 *
 * Expects a document laid out (layoutFlows), as a host reads one: the boxes are the
 * places the document holds.
 *
 * @param doc - Searched but not modified
 * @param flowId - The flow to read; must exist and be a flow
 * @param definitions - Type table the boxes and `features.text` are read from. Measures
 *   text, so a text measurement must have been offered where the flow holds any
 * @returns One summary per direct child, top first; what a group holds is left out, the
 *   group standing for it. Empty for a flow holding nothing
 * @throws {@link DocOperationError} when the id is missing or is not a flow
 */
export const getFlowOutline = (
	doc: CanvasDoc,
	flowId: string,
	definitions: DocDefinitions,
): FlowChildSummary[] =>
	requireFlow(doc, flowId, definitions).children.map((child) => {
		const object = child as ObjectRecord;
		const text = definitions.has(object.type)
			? readObjectText(object, definitions)
			: null;
		return {
			id: object.id,
			type: object.type,
			bounds: calcObjectRotatedBounds(object, definitions),
			text: text === null ? null : cutOutlineText(text),
		};
	});
