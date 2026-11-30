import { calcFlowLayout } from "@jiscribe/doc/model/objects/primitives/flow/calcFlowLayout";
import { readFlowSpacing } from "@jiscribe/doc/model/objects/primitives/flow/FlowDoc";
import { isPoly } from "@jiscribe/doc/model/objects/types/Poly";
import type { Poly } from "@jiscribe/doc/model/objects/types/Poly";
import {
	roundDocCoordinate,
	roundDocPoint,
	roundDocSize,
} from "@jiscribe/doc/model/objects/utils/roundDocNumbers";
import { isFrame } from "@jiscribe/geometry";
import type { Frame, Point } from "@jiscribe/geometry";

import {
	calcStateRotatedBounds,
	calcStateRotatedLeafBounds,
} from "./calcStateRotatedBounds";
import type { ObjectState } from "../objects/base/ObjectState";
import { isFlowState } from "../objects/primitives/flow/FlowState";
import type { FlowState } from "../objects/primitives/flow/FlowState";
import { isGroupState } from "../objects/primitives/group/GroupState";
import { isTextState } from "../objects/primitives/text/TextState";
import type { ObjectContentResizerRegistry } from "../registry/ObjectContentResizerRegistry";

/**
 * One object moved by a delta, its group's frame included: a box's centre or a
 * shape's points shifted, which is what every shipped `moveByDelta` does, and
 * rounded to the precision the document stores. The rounding is what makes a
 * settled place depend on the stack alone, not on where the object came from, so
 * a flow rebuilt from its document and one rebuilt around the states the canvas
 * holds come out the same (canvasToStateReusing). A state carrying neither comes
 * back as it is.
 */
const translateStateGeometry = (
	object: ObjectState,
	delta: Point,
): ObjectState => {
	if (isFrame(object)) {
		const moved: ObjectState & Frame = {
			...object,
			cx: roundDocCoordinate(object.cx + delta.x),
			cy: roundDocCoordinate(object.cy + delta.y),
		};
		return moved;
	}
	if (isPoly(object)) {
		const moved: ObjectState & Poly = {
			...object,
			points: object.points.map((point) =>
				roundDocPoint({ x: point.x + delta.x, y: point.y + delta.y }),
			),
		};
		return moved;
	}
	return object;
};

/**
 * Whether two coordinates are one as the document stores it: a child whose box a
 * move left a float tail off its place is not written again, so a drag of a flow,
 * which carries its children along, settles nothing.
 */
const isSameStoredCoordinate = (left: number, right: number): boolean =>
	roundDocCoordinate(left) === roundDocCoordinate(right);

/** Moves an object and, for a group, everything it holds, writing each moved state into `objects`. */
const translateStateTree = (
	objects: Record<string, ObjectState>,
	id: string,
	delta: Point,
): void => {
	const object = objects[id];
	if (object === undefined) {
		return;
	}
	objects[id] = translateStateGeometry(object, delta);
	if (isGroupState(object)) {
		for (const childId of object.childIds) {
			translateStateTree(objects, childId, delta);
		}
	}
};

/**
 * Settles one flow inside `objects`: each text it stacks is put in the block layout
 * at the flow's inner width and measured again, each child's box is measured with
 * its rotation applied (calcStateRotatedBounds), each child is moved — with what it
 * holds — so that box sits where calcFlowLayout puts it, and the flow's height
 * becomes what the stack comes to, its top edge staying put. The doc layer's
 * settleFlows does the same over a document.
 *
 * Only what changes as the document stores it is written, each as a new object,
 * moved children and the height rounded to the document's precision; a settled
 * flow writes nothing.
 *
 * @param objects - Read and written in place, a copy-on-write view or a record the
 *   caller owns; the states it already holds are never mutated
 * @param flowId - The flow to settle; an id naming no flow writes nothing
 * @param contentResizer - The per-canvas content-resizer registry a text given a new width is measured again with
 * @param draggedGroupTopLefts - The groups the flow stacks that a drag is working
 *   inside, each with the top-left its box had when the drag started. Such a group is
 *   held there — never moved, whatever its shapes do — and measured from that corner
 *   to the right and bottom edges of what it holds now (calcStateRotatedLeafBounds),
 *   so what follows it restacks as the drag goes; a shape dragged above or left of the
 *   corner adds nothing. Omitted, every group is measured by its cached frame
 * @returns Whether anything was written
 */
export const settleFlowState = (
	objects: Record<string, ObjectState>,
	flowId: string,
	contentResizer: ObjectContentResizerRegistry,
	draggedGroupTopLefts?: ReadonlyMap<string, Point>,
): boolean => {
	const flow = objects[flowId];
	if (!isFlowState(flow)) {
		return false;
	}
	let isWritten = false;
	const { padding, gap } = readFlowSpacing(flow);
	const innerWidth = flow.width - 2 * padding;
	const resizeText = contentResizer.get("text");

	for (const childId of flow.childIds) {
		const child = objects[childId];
		if (
			!isTextState(child) ||
			(child.textLayout === "block" && child.width === innerWidth)
		) {
			continue;
		}
		const widened = {
			...child,
			textLayout: "block" as const,
			width: innerWidth,
		};
		objects[childId] = resizeText ? resizeText(widened, {}) : widened;
		isWritten = true;
	}

	const boxes = flow.childIds.map((childId) => {
		const child = objects[childId];
		if (child === undefined) {
			return null;
		}
		const draggedTopLeft = draggedGroupTopLefts?.get(childId);
		if (draggedTopLeft === undefined) {
			return calcStateRotatedBounds(child, objects);
		}
		const leafBox = calcStateRotatedLeafBounds(child, objects);
		return leafBox === null
			? null
			: {
					...draggedTopLeft,
					width: Math.max(leafBox.x + leafBox.width - draggedTopLeft.x, 0),
					height: Math.max(leafBox.y + leafBox.height - draggedTopLeft.y, 0),
				};
	});
	const top = flow.cy - flow.height / 2;
	const layout = calcFlowLayout(
		{
			x: flow.cx - flow.width / 2,
			y: top,
			width: flow.width,
			padding,
			gap,
		},
		boxes,
	);
	flow.childIds.forEach((childId, index) => {
		const box = boxes[index];
		const target = layout.childPositions[index];
		if (
			box === null ||
			target === null ||
			draggedGroupTopLefts?.has(childId) === true
		) {
			return;
		}
		if (
			isSameStoredCoordinate(box.x, target.x) &&
			isSameStoredCoordinate(box.y, target.y)
		) {
			return;
		}
		translateStateTree(objects, childId, {
			x: target.x - box.x,
			y: target.y - box.y,
		});
		isWritten = true;
	});

	const height = roundDocSize(layout.height);
	if (flow.height !== height) {
		const settledFlow: FlowState = {
			...flow,
			height,
			cy: top + height / 2,
		};
		objects[flowId] = settledFlow;
		isWritten = true;
	}
	return isWritten;
};
