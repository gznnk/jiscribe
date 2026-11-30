import { EPSILON, type Rect } from "@jiscribe/geometry";

import { DocOperationError } from "./errors";
import { isFlowObject, isRotatedGroup } from "./utils/flowMembership";
import { requireFiniteNumber } from "./utils/numberArgs";
import {
	findRepeatedIds,
	isInFlow,
	type ObjectLocation,
	type ObjectRecord,
	readChildren,
	rejectIds,
	requireObject,
	requireObjects,
} from "./utils/objectAccess";
import {
	type DocDefinitions,
	isConnectorObject,
	translateObject,
} from "./utils/objectGeometry";
import { calcObjectRotatedBounds } from "./utils/objectRotatedBounds";
import { readObjectText } from "./utils/textFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import { calcFlowLayout } from "../model/objects/primitives/flow/calcFlowLayout";
import { readFlowSpacing } from "../model/objects/primitives/flow/FlowDoc";
import { TextFeatures } from "../model/objects/primitives/text/TextDoc";

/** Room left between a flow's right edge and what {@link removeFromFlow} takes out of it, in px. */
const REMOVED_FROM_FLOW_OFFSET = 40;

/** How many characters of an object's text {@link getFlowOutline} reports. */
const FLOW_OUTLINE_TEXT_LENGTH = 80;

const readNumber = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) ? value : 0;

/**
 * Read `id` as a flow, failing when it is something else.
 *
 * @throws {@link DocOperationError} when the id is missing or names another type
 */
export const requireFlow = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): ObjectLocation & { children: ObjectDoc[] } => {
	const location = requireObject(doc, id, definitions);
	if (!isFlowObject(location.object, definitions)) {
		throw new DocOperationError(
			`${id} is "${location.object.type}", not a flow`,
		);
	}
	return { ...location, children: readChildren(location.object, definitions) };
};

/**
 * Put a text the flow holds into the block layout at the flow's inner width, which is
 * what a flow's text is laid out in. A field already holding its value is left
 * unwritten.
 */
const fitTextToFlow = (text: ObjectRecord, innerWidth: number): void => {
	if (text.textLayout !== "block") {
		text.textLayout = "block";
	}
	if (text.width !== innerWidth) {
		text.width = innerWidth;
	}
};

/**
 * Settle one flow: its texts' widths, then each child's box measured with its rotation
 * applied (calcObjectRotatedBounds), then each child moved — with what it holds — so its
 * box sits where calcFlowLayout puts it, then the flow's height. Nothing that already
 * reads its settled value is written, so settling a settled flow writes nothing.
 */
const settleFlow = (flow: ObjectRecord, definitions: DocDefinitions): void => {
	const { padding, gap } = readFlowSpacing(flow);
	const width = readNumber(flow.width);
	const children = readChildren(flow, definitions);
	if (definitions.has(TextFeatures.type)) {
		for (const child of children) {
			if (child.type === TextFeatures.type) {
				fitTextToFlow(child, width - 2 * padding);
			}
		}
	}
	const boxes = children.map((child) =>
		calcObjectRotatedBounds(child, definitions),
	);
	const layout = calcFlowLayout(
		{ x: readNumber(flow.x), y: readNumber(flow.y), width, padding, gap },
		boxes,
	);
	children.forEach((child, index) => {
		const box = boxes[index];
		const target = layout.childPositions[index];
		if (box === null || target === null) {
			return;
		}
		const deltaX = target.x - box.x;
		const deltaY = target.y - box.y;
		// A turned box is read back through trigonometry, so a settled child can
		// measure a float tail away from where it was put.
		if (Math.abs(deltaX) > EPSILON || Math.abs(deltaY) > EPSILON) {
			translateObject(child, deltaX, deltaY, definitions);
		}
	});
	if (flow.height !== layout.height) {
		flow.height = layout.height;
	}
};

/**
 * Settle every flow in the document, mutating `doc` in place: each text a flow holds
 * goes into the block layout at the flow's inner width, each child is moved so the
 * flow stacks them top to bottom (calcFlowLayout), and each flow's `height` is
 * rewritten to what that stack comes to. What already reads its settled value is left
 * unwritten, so a settled document comes back unchanged and settling twice is settling
 * once. A document holding no flow is not written at all.
 *
 * Every editing op of `createDocOps` ends with this, and a host reading a document
 * from a file runs it once after the parse, the parser deriving nothing. Measures text,
 * so the host must have offered a text measurement first (in `@jiscribe/doc-tools`,
 * `offerNodeTextMeasurement()`), or a flow holding text throws.
 *
 * @param doc - Mutated in place; only flows at the root are settled, the one place a flow may sit
 * @param definitions - Type table the boxes, `features.children` and the text type are read from; a flow is settled only where the table registers it, and a child of a type it does not know keeps its place and takes no room
 */
export const settleFlows = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): void => {
	for (const object of doc.root as ObjectRecord[]) {
		if (isFlowObject(object, definitions)) {
			settleFlow(object, definitions);
		}
	}
};

/**
 * Check `index` as a position in a list of `length` entries, an insertion point
 * included.
 *
 * @param index - The position asked for; undefined means the end
 * @returns The position to insert at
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

/** What {@link placeInFlow} puts where. */
export type PlaceInFlowParams = {
	/** The flow to stack into. */
	flowId: string;
	/** The objects to stack, in the order they are to be stacked in; each at most once. */
	ids: readonly string[];
	/**
	 * Where the first of them goes among the flow's children once the ones being moved
	 * are taken out of it, 0 being the top; omitted puts them at the bottom.
	 */
	index?: number;
};

/**
 * Stack objects into a flow, or move children of the flow to another place in it,
 * mutating `doc` in place. They go in together, in the order given, at `index`.
 *
 * @param doc - Mutated in place
 * @param params - The flow, the objects and the position; see {@link PlaceInFlowParams}
 * @param definitions - Type table `features.children` is read from
 * @throws {@link DocOperationError} before anything moves: for a missing id or one that
 *   is not a flow, a repeated id, a connector, a flow, a group turned by a rotation
 *   other than 0, an object inside a group or stacked in another flow, and an index that
 *   is not a whole number from 0 to the number of children the flow keeps
 */
export const placeInFlow = (
	doc: CanvasDoc,
	params: PlaceInFlowParams,
	definitions: DocDefinitions,
): void => {
	const flow = requireFlow(doc, params.flowId, definitions);
	rejectIds(findRepeatedIds(params.ids), "given more than once");
	const locations = requireObjects(doc, params.ids, definitions);
	rejectIds(
		locations
			.filter(({ object }) => isConnectorObject(object))
			.map(({ object }) => object.id),
		"a connector follows the objects it joins and cannot be stacked in a flow",
	);
	rejectIds(
		locations
			.filter(({ object }) => isFlowObject(object, definitions))
			.map(({ object }) => object.id),
		"a flow sits at the root only and cannot be stacked in a flow",
	);
	rejectIds(
		locations
			.filter(({ object }) => isRotatedGroup(object, definitions))
			.map(({ object }) => object.id),
		"a rotated group cannot be stacked in a flow: set its rotation to 0 first",
	);
	rejectIds(
		locations
			.filter(
				(location) =>
					location.parent !== undefined &&
					location.parent !== flow.object &&
					!isInFlow(location, definitions),
			)
			.map(({ object }) => object.id),
		"is inside a group: take it out of the group first",
	);
	rejectIds(
		locations
			.filter(
				(location) =>
					location.parent !== flow.object && isInFlow(location, definitions),
			)
			.map(({ object }) => object.id),
		"is stacked in another flow: take it out of that flow with removeFromFlow first",
	);
	const movedObjects = new Set<ObjectDoc>(
		locations.map(({ object }) => object),
	);
	const index = requireFlowIndex(
		params.index,
		flow.children.filter((child) => !movedObjects.has(child)).length,
	);

	// Spliced by identity, since taking one out shifts the others' indexes.
	for (const { object, siblings } of locations) {
		siblings.splice(siblings.indexOf(object), 1);
	}
	flow.children.splice(index, 0, ...locations.map(({ object }) => object));
};

/** What {@link removeFromFlow} takes out, and where it puts it. */
export type RemoveFromFlowParams = {
	/** Children of a flow to take out, in the order they are to be laid out in; each at most once. */
	ids: readonly string[];
	/**
	 * Left edge, in px, of the column they are laid out in; omitted puts it 40px right
	 * of the first id's flow.
	 */
	x?: number;
	/** Top edge, in px, of that column; omitted keeps the first id's top as it was in the flow. */
	y?: number;
};

/**
 * Take children out of their flows, mutating `doc` in place: each goes to the end of
 * `doc.root` (drawn over everything), and they are laid out top to bottom in the order
 * given, each box (measured with its rotation applied) `gap` of the first id's flow
 * below the one before. A text keeps the block layout and the width the flow gave it.
 * What a child holds moves with it; an object of a type this instance does not know
 * cannot be measured, and keeps its place.
 *
 * @param doc - Mutated in place
 * @param params - The children and the column's top-left; see {@link RemoveFromFlowParams}
 * @param definitions - Type table the boxes and `features.children` are read from
 * @throws {@link DocOperationError} before anything moves: for a missing id, a repeated
 *   id, an object that is not directly in a flow, and an `x` / `y` that is not finite
 */
export const removeFromFlow = (
	doc: CanvasDoc,
	params: RemoveFromFlowParams,
	definitions: DocDefinitions,
): void => {
	if (params.x !== undefined) {
		requireFiniteNumber(params.x, "x");
	}
	if (params.y !== undefined) {
		requireFiniteNumber(params.y, "y");
	}
	rejectIds(findRepeatedIds(params.ids), "given more than once");
	const locations = requireObjects(doc, params.ids, definitions);
	rejectIds(
		locations
			.filter((location) => !isInFlow(location, definitions))
			.map(({ object }) => object.id),
		"is not stacked in a flow, so there is nothing to take it out of",
	);
	if (locations.length === 0) {
		return;
	}

	const firstFlow = locations[0].parent as ObjectRecord;
	const { gap } = readFlowSpacing(firstFlow);
	const boxes = locations.map(({ object }) =>
		calcObjectRotatedBounds(object, definitions),
	);
	const left =
		params.x ??
		readNumber(firstFlow.x) +
			readNumber(firstFlow.width) +
			REMOVED_FROM_FLOW_OFFSET;
	let nextTop = params.y ?? boxes.find((box) => box !== null)?.y ?? 0;

	for (const { object, siblings } of locations) {
		siblings.splice(siblings.indexOf(object), 1);
	}
	locations.forEach(({ object }, index) => {
		const box = boxes[index];
		if (box === null) {
			return;
		}
		translateObject(object, left - box.x, nextTop - box.y, definitions);
		nextTop += box.height + gap;
	});
	doc.root.push(...locations.map(({ object }) => object));
};

/** One child of a flow as {@link getFlowOutline} reports it. */
export type FlowOutlineEntry = {
	/** The child's id. */
	id: string;
	/** Its type name. */
	type: string;
	/** 0-based position in the flow, the top being 0. */
	index: number;
	/** The box it is stacked by, its rotation applied; null for a type this instance does not know. */
	bounds: Rect | null;
	/** The first 80 characters of its text as plain characters; null for a type holding none (a group included). */
	text: string | null;
};

/**
 * Read what a flow stacks, top to bottom — the outline a caller reads to find the
 * paragraph to change, rather than the whole document.
 *
 * @param doc - Searched but not modified
 * @param flowId - The flow to read; must exist and be a flow
 * @param definitions - Type table the boxes and `features.text` are read from
 * @returns One entry per child, in the flow's order; empty for a flow holding nothing
 * @throws {@link DocOperationError} when the id is missing or is not a flow
 */
export const getFlowOutline = (
	doc: CanvasDoc,
	flowId: string,
	definitions: DocDefinitions,
): FlowOutlineEntry[] =>
	requireFlow(doc, flowId, definitions).children.map((child, index) => {
		const object = child as ObjectRecord;
		const known = definitions.has(object.type);
		const text = known ? readObjectText(object, definitions) : null;
		return {
			id: object.id,
			type: object.type,
			index,
			bounds: calcObjectRotatedBounds(object, definitions),
			text:
				text === null
					? null
					: Array.from(text).slice(0, FLOW_OUTLINE_TEXT_LENGTH).join(""),
		};
	});
