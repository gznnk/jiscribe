import { readFlowSpacing } from "@jiscribe/doc/rules/flow/readFlowSpacing";
import { calcBoundingBox, convertBoundingBoxToRect } from "@jiscribe/geometry";
import type { Point, Rect } from "@jiscribe/geometry";

import { createDragStartExtraKey } from "./dragStartExtras";
import { includesFlowChild } from "./flowSelectionRules";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { FlowState } from "../../states/objects/primitives/flow/FlowState";
import { calcStateRotatedBounds } from "../../states/utils/calcStateRotatedBounds";
import {
	findParentFlow,
	isStackableInFlow,
} from "../../states/utils/parentState";
import type { FlowDropTarget } from "../CanvasTypes";

/** What a move drag does about flows (classifyFlowDragEffect). */
export type FlowDragEffect = "drop" | "blocked" | "none";

/**
 * What a move drag of the selection does about flows:
 * - `"drop"`: it moves no flow and nothing inside a group, only objects at the root
 *   and children of flows, from any number of flows; a release can put them into a
 *   flow or take them out
 * - `"blocked"`: it moves a child of a flow that is not itself selected together
 *   with a flow or with a shape inside a group, so it moves nothing (the child's flow
 *   would pull it back each frame)
 * - `"none"`: any other move, such as a flow with its own children or a shape inside
 *   a group, which does nothing about flows and moves as it always did
 *
 * @param selectedIds - The top-level objects the drag moves
 * @param objects - The object map their parents are read from, the drag's start state
 */
export const classifyFlowDragEffect = (
	selectedIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): FlowDragEffect => {
	const selectedSet = new Set(selectedIds);
	let holdsFlow = false;
	let holdsNested = false;
	let holdsChildOfUnselectedFlow = false;
	for (const id of selectedIds) {
		const object = objects[id];
		if (isFlowState(object)) {
			holdsFlow = true;
			continue;
		}
		const parentFlow = findParentFlow(objects, object);
		if (parentFlow !== undefined) {
			if (!selectedSet.has(parentFlow.id)) {
				holdsChildOfUnselectedFlow = true;
			}
			continue;
		}
		if (object?.parentId !== undefined) {
			holdsNested = true;
		}
	}
	if (!holdsFlow && !holdsNested) {
		return "drop";
	}
	return holdsChildOfUnselectedFlow ? "blocked" : "none";
};

/**
 * Whether a flow stacks every one of the objects (isStackableInFlow), which a move
 * drag reads once at its dragStart.
 *
 * @param movedIds - The top-level objects the drag moves; an id missing from `objects` counts as not stackable
 * @param objects - The object map the ids name, the drag's start state
 */
export const isEachStackableInFlow = (
	movedIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): boolean =>
	movedIds.every((id) => {
		const object = objects[id];
		return object !== undefined && isStackableInFlow(object);
	});

/**
 * The flows at the root, the front-most first: the drop targets a move drag, or a
 * drag off the StencilLibrary, considers, read once at its dragStart.
 *
 * @param rootIds - The canvas's root ids, back to front
 * @param objects - The object map the root ids name
 */
export const collectFlowIds = (
	rootIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): string[] => rootIds.filter((id) => isFlowState(objects[id])).reverse();

/**
 * What a move drag settles about flows at its dragStart, from the settled selection
 * and the start state, and reads on every frame instead of walking the document or
 * the selection again. Filed in the start snapshot under {@link FLOW_DRAG_FACTS_KEY}.
 */
export type FlowDragFacts = {
	/** The flows at the root, the front-most first (collectFlowIds). */
	flowIds: readonly string[];
	/** What the drag does about flows (classifyFlowDragEffect). */
	flowEffect: FlowDragEffect;
	/** Whether the selection holds a flow's direct child (includesFlowChild). */
	holdsFlowChild: boolean;
	/** Whether a flow stacks every moved object (isEachStackableInFlow); false leaves every frame without a target. */
	isMovedStackable: boolean;
};

/** The start snapshot key a move drag's {@link FlowDragFacts} are filed under. */
export const FLOW_DRAG_FACTS_KEY =
	createDragStartExtraKey<FlowDragFacts>("flowDragFacts");

/**
 * What a move drag of the selection settles about flows: one pass over the root
 * and a few over the selection, at its dragStart.
 *
 * @param selectedIds - The top-level objects the drag moves, the selection already settled
 * @param rootIds - The canvas's root ids, back to front
 * @param objects - The drag's start state
 */
export const collectFlowDragFacts = (
	selectedIds: readonly string[],
	rootIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): FlowDragFacts => ({
	flowIds: collectFlowIds(rootIds, objects),
	flowEffect: classifyFlowDragEffect(selectedIds, objects),
	holdsFlowChild: includesFlowChild(selectedIds, objects),
	isMovedStackable: isEachStackableInFlow(selectedIds, objects),
});

/**
 * The front-most flow whose box, its padding and edges included, holds the
 * pointer: where a drop would go (resolveFlowDropTarget) and whether a frame is
 * one for the flow drag handler at all, decided alike so the two never part at a
 * flow's edge. Costs one pass over the flows.
 *
 * @param pointer - In SVG coordinates
 * @param flowIds - The flows to consider, the front-most first; an id that names no flow is skipped
 * @param objects - The drag's start state, which the flows' boxes are read from
 * @returns The flow and its box; undefined when the pointer is over none
 */
export const findFlowUnderPointer = (
	pointer: Point,
	flowIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): { flow: FlowState; flowBox: Rect } | undefined => {
	for (const flowId of flowIds) {
		const flow = objects[flowId];
		if (!isFlowState(flow)) {
			continue;
		}
		const flowBox = convertBoundingBoxToRect(calcBoundingBox(flow));
		if (
			pointer.x < flowBox.x ||
			pointer.x > flowBox.x + flowBox.width ||
			pointer.y < flowBox.y ||
			pointer.y > flowBox.y + flowBox.height
		) {
			continue;
		}
		return { flow, flowBox };
	}
	return undefined;
};

/** What resolveFlowDropTarget decides from. */
export type FlowDropQuery = {
	/** The pointer, in SVG coordinates: where the drop goes is the pointer's, not the dragged shapes' (a snap or an axis lock may hold them off it). */
	pointer: Point;
	/** Whether Alt is held, which places the objects freely wherever they are dropped. */
	isAltHeld: boolean;
	/** The flows to consider, the front-most first (collectFlowIds). */
	flowIds: readonly string[];
	/** The top-level objects the drag moves: the children kept in the target are counted without them. Empty for a drag off the StencilLibrary, whose shape is not made yet. */
	movedIds: readonly string[];
	/** Whether every moved object is one a flow stacks, as the drag read it at dragStart (FlowDragFacts, or StencilFlowDropFacts for the shape a stencil drag makes). */
	isMovedStackable: boolean;
	/** The drag's start state: the flows are not restacked while it lasts, so their children stand where it has them. */
	objects: Readonly<Record<string, ObjectState>>;
};

/**
 * Where a release would put what a move drag moves, or the shape a drag off the
 * StencilLibrary makes: the front-most flow whose box
 * (its padding included) holds the pointer, unless Alt is held, there is no flow, or
 * something moved is not one a flow stacks. The place in it is before the first
 * child — the moved ones not counted — whose box's middle is below the pointer, at
 * the end when there is none, and 0 in a flow left with no child. The insertion line
 * runs across the room inside the padding, halfway between the two children it falls
 * between, half a gap above the first or below the last, and on the inner top edge
 * in a flow left empty.
 *
 * Costs one pass over the flows and one over the target's children; the moved
 * objects are not visited.
 *
 * @param query - The pointer, the modifier and what is dragged; see {@link FlowDropQuery}
 * @returns The target; null for a free drop
 */
export const resolveFlowDropTarget = ({
	pointer,
	isAltHeld,
	flowIds,
	movedIds,
	isMovedStackable,
	objects,
}: FlowDropQuery): FlowDropTarget | null => {
	if (isAltHeld || flowIds.length === 0 || !isMovedStackable) {
		return null;
	}
	const underPointer = findFlowUnderPointer(pointer, flowIds, objects);
	if (underPointer !== undefined) {
		const { flow, flowBox } = underPointer;
		const { padding, gap } = readFlowSpacing(flow);
		const movedSet = new Set(movedIds);
		// Positions among the children the flow keeps; one with no box counts but
		// takes no part in where the pointer falls.
		const keptBoxes = flow.childIds
			.filter((childId) => !movedSet.has(childId))
			.map((childId) => {
				const child = objects[childId];
				return child === undefined
					? null
					: calcStateRotatedBounds(child, objects);
			});
		const index = keptBoxes.findIndex(
			(box) => box !== null && pointer.y < box.y + box.height / 2,
		);
		const insertAt = index === -1 ? keptBoxes.length : index;
		const before =
			keptBoxes.slice(0, insertAt).findLast((box) => box !== null) ?? null;
		const after = keptBoxes.slice(insertAt).find((box) => box !== null) ?? null;
		let lineY: number;
		if (before !== null && after !== null) {
			lineY = (before.y + before.height + after.y) / 2;
		} else if (after !== null) {
			lineY = after.y - gap / 2;
		} else if (before !== null) {
			lineY = before.y + before.height + gap / 2;
		} else {
			lineY = flowBox.y + padding;
		}
		return {
			flowId: flow.id,
			index: insertAt,
			flowBox,
			lineY,
			lineLeft: flowBox.x + padding,
			lineRight: flowBox.x + flowBox.width - padding,
		};
	}
	return null;
};
