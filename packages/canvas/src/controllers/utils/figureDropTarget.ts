import { isFigureContentType } from "@jiscribe/doc/rules/flow/flowPlacement";
import {
	convertFrameToRect,
	convertRectToBoundingBox,
	isPointInBoundingBox,
	type Point,
} from "@jiscribe/geometry";

import { getTopLevelSelectedIds } from "./getTopLevelSelectedIds";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFigureState } from "../../states/objects/primitives/figure/FigureState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { FigureDropBox, FigureDropTarget } from "../CanvasTypes";

/**
 * Whether an object of `type` may be put into a figure by a drop (isFigureContentType).
 *
 * @param type - An object type or a preset's `objectType`; an unknown type answers true
 */
export const isFigureDropType = (type: string): boolean =>
	isFigureContentType({ type });

/**
 * The ids a move drag's release may put into a figure or take out of one: the
 * top-level selected ids (getTopLevelSelectedIds) of a type that may go into a
 * figure, sitting directly at the root or directly in a figure. So a group goes
 * whole and a member a drill-down selected inside a group stays in its group.
 *
 * @param selectedIds - The selection, in selection order; the result keeps it
 * @param objects - The map the ids and their parents are read in
 */
export const collectFigureDropIds = (
	selectedIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): string[] =>
	getTopLevelSelectedIds(selectedIds, objects).filter((id) => {
		const object = objects[id];
		return (
			object !== undefined &&
			isFigureDropType(object.type) &&
			(object.parentId === undefined || isFigureState(objects[object.parentId]))
		);
	});

/**
 * Every figure's box, back to front. A figure sits only directly in a flow and a
 * flow only at the root, so only the roots and the flows' children are read.
 *
 * @param objects - The map the ids are read in
 * @param rootIds - The roots, back to front
 * @returns An empty list for a document holding no figure
 */
export const collectFigureDropBoxes = (
	objects: Readonly<Record<string, ObjectState>>,
	rootIds: readonly string[],
): FigureDropBox[] => {
	const boxes: FigureDropBox[] = [];
	for (const rootId of rootIds) {
		const flow = objects[rootId];
		if (!isFlowState(flow)) {
			continue;
		}
		for (const childId of flow.childIds) {
			const child = objects[childId];
			if (isFigureState(child)) {
				boxes.push({
					figureId: childId,
					box: convertRectToBoundingBox(convertFrameToRect(child)),
				});
			}
		}
	}
	return boxes;
};

/**
 * The figure a drop at `point` lands in: the front-most of `boxes` holding it,
 * edges included.
 *
 * @param point - The drop point, in world coordinates
 * @param boxes - Back to front, as collectFigureDropBoxes lists them
 * @returns The figure's id, or null for the top level
 */
export const pickFigureDropTarget = (
	point: Point,
	boxes: readonly FigureDropBox[],
): string | null => {
	for (let index = boxes.length - 1; index >= 0; index--) {
		if (isPointInBoundingBox(point, boxes[index].box)) {
			return boxes[index].figureId;
		}
	}
	return null;
};

/**
 * The drop target a drag starts with: every figure's box, collected once for the
 * whole drag, and the one holding the first drop point.
 *
 * @param point - The drop point at dragStart, in world coordinates
 * @param objects - The map the ids are read in; the drag's start snapshot
 * @param rootIds - The roots, back to front
 */
export const startFigureDropTarget = (
	point: Point,
	objects: Readonly<Record<string, ObjectState>>,
	rootIds: readonly string[],
): FigureDropTarget => {
	const boxes = collectFigureDropBoxes(objects, rootIds);
	return { boxes, figureId: pickFigureDropTarget(point, boxes) };
};

/**
 * A drag's drop target after the drop point moved to `point`.
 *
 * @param target - The drag's target as the previous frame left it
 * @param point - The drop point this frame, in world coordinates
 * @returns `target` itself when the figure is the same, so what draws it has nothing to redo
 */
export const followFigureDropTarget = (
	target: FigureDropTarget,
	point: Point,
): FigureDropTarget => {
	const figureId = pickFigureDropTarget(point, target.boxes);
	return figureId === target.figureId ? target : { ...target, figureId };
};
