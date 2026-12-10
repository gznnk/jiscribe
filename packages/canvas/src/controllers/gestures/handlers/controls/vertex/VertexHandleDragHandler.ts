import { isPoly } from "@jiscribe/doc";
import {
	copyPolyVertex,
	degreesToRadians,
	type Point,
	type PolyVertex,
} from "@jiscribe/geometry";

import {
	isVertexHandleAction,
	parseVertexHandleAction,
	vertexHandleKeyOf,
	type VertexHandleTarget,
} from "./vertexHandleAction";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { claimDrag } from "../../../../utils/claimDrag";
import { closeStencilPopups } from "../../../../utils/closeStencilPopups";
import { commitEdit, commitEditIfChanged } from "../../../../utils/commitEdit";
import { createCowObjects } from "../../../../utils/cowObjects";
import { writeDragFeedback } from "../../../../utils/writeDragFeedback";
import { ControlStrategy } from "../../../registry/ControlStrategy";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { applyAxisLock } from "../../utils/axisLock";

/**
 * How far from exactly opposite (degrees) a vertex's two handles may point and
 * still be dragged as one line.
 */
const LINKED_HANDLES_TOLERANCE_DEG = 1;

/**
 * Whether a vertex's two handles point in opposite directions along one line,
 * within {@link LINKED_HANDLES_TOLERANCE_DEG}: what makes dragging one turn the
 * other. False when either is missing or of zero length.
 */
const areHandlesOpposite = (
	handleIn: Point | undefined,
	handleOut: Point | undefined,
): boolean => {
	if (handleIn === undefined || handleOut === undefined) {
		return false;
	}
	if (
		Math.hypot(handleIn.x, handleIn.y) === 0 ||
		Math.hypot(handleOut.x, handleOut.y) === 0
	) {
		return false;
	}
	const cross = handleIn.x * handleOut.y - handleIn.y * handleOut.x;
	const dot = handleIn.x * handleOut.x + handleIn.y * handleOut.y;
	// The angle between handleOut and the reverse of handleIn
	return (
		Math.atan2(Math.abs(cross), -dot) <=
		degreesToRadians(LINKED_HANDLES_TOLERANCE_DEG)
	);
};

/** The vertex an action names on `object`, provided the handle it names is there. */
const resolveHandleVertex = (
	object: unknown,
	target: VertexHandleTarget,
): PolyVertex | null => {
	if (!isPoly(object)) {
		return null;
	}
	const vertex: PolyVertex | undefined = object.points[target.vertexIndex];
	if (vertex === undefined) {
		return null;
	}
	return vertex[vertexHandleKeyOf(target.side)] === undefined ? null : vertex;
};

/**
 * Handles the knob at the tip of a poly vertex's curve handle.
 *
 * Target format: data-id=<objectId>, data-action="vertex-handle:<vertexIndex>:<in|out>"
 * (vertexHandleAction)
 *
 * Behavior:
 * - drag: the handle's tip follows the cursor (Shift locks it to an axis
 *   through the vertex; no snapping). When the vertex's two handles were in one
 *   line at the drag's start (areHandlesOpposite), the other one turns to stay
 *   opposite, keeping its length, except on frames with Alt held
 * - dragEnd: commits the handle
 * - doubleClick: removes that handle from the vertex, the other one kept
 * - click: nothing; the vertex stays picked throughout
 */
export class VertexHandleDragHandler extends ControlStrategy {
	supports(event: CanvasEvent): boolean {
		return (
			event.targetKind === "control" &&
			event.targetAction !== undefined &&
			isVertexHandleAction(event.targetAction)
		);
	}

	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
	): CanvasControllerState {
		const objectId = event.targetId;
		const target =
			event.targetAction === undefined
				? null
				: parseVertexHandleAction(event.targetAction);
		if (!objectId || target === null) {
			return state;
		}

		switch (event.type) {
			case "dragStart":
				return this.handleDragStart(state, objectId, target);
			case "drag":
				return this.handleDrag(state, event, objectId, target);
			case "dragEnd":
				return commitEditIfChanged(
					state,
					this.handleDrag(state, event, objectId, target),
				);
			case "doubleClick":
				return this.removeHandle(state, objectId, target);
			default:
				return state;
		}
	}

	/**
	 * Claims the drag. The vertex pick stays, its handle knobs being drawn only
	 * for the picked vertex.
	 */
	private handleDragStart(
		state: CanvasControllerState,
		objectId: string,
		target: VertexHandleTarget,
	): CanvasControllerState {
		if (resolveHandleVertex(state.objects[objectId], target) === null) {
			return state;
		}
		return claimDrag(
			{ ...state, objectMenuOpenId: null, ...closeStencilPopups() },
			{ kind: "vertex" },
			{ edgeScroll: true },
		);
	}

	private handleDrag(
		state: CanvasControllerState,
		event: CanvasEvent,
		objectId: string,
		target: VertexHandleTarget,
	): CanvasControllerState {
		const startSnapshot = state.drag?.startSnapshot;
		if (!startSnapshot) {
			return state;
		}
		const startObject = startSnapshot.objects[objectId];
		const startVertex = resolveHandleVertex(startObject, target);
		if (!isPoly(startObject) || startVertex === null) {
			return state;
		}

		const axisLock = applyAxisLock(startVertex, event.last, {
			shift: event.mods.shift,
			zoom: state.viewport.zoom,
			originSnap: false,
		});
		const draggedOffset: Point = {
			x: axisLock.point.x - startVertex.x,
			y: axisLock.point.y - startVertex.y,
		};

		const draggedKey = vertexHandleKeyOf(target.side);
		const oppositeKey = vertexHandleKeyOf(target.side === "in" ? "out" : "in");
		const newVertex = copyPolyVertex(startVertex);
		newVertex[draggedKey] = draggedOffset;

		const startOpposite = startVertex[oppositeKey];
		const draggedLength = Math.hypot(draggedOffset.x, draggedOffset.y);
		if (
			startOpposite !== undefined &&
			!event.mods.alt &&
			draggedLength > 0 &&
			areHandlesOpposite(startVertex.handleIn, startVertex.handleOut)
		) {
			const scale =
				Math.hypot(startOpposite.x, startOpposite.y) / draggedLength;
			// `0 -` keeps a zero component +0
			newVertex[oppositeKey] = {
				x: 0 - draggedOffset.x * scale,
				y: 0 - draggedOffset.y * scale,
			};
		}

		const newPoints = [...startObject.points];
		newPoints[target.vertexIndex] = newVertex;

		// COW view over the previous frame's map (rebased internally, #213)
		const updatedObject = { ...startObject, points: newPoints };
		const updatedObjects = createCowObjects(state.objects);
		updatedObjects[objectId] = updatedObject;

		return writeDragFeedback(
			{ ...state, objects: updatedObjects },
			{ axisLockFeedback: axisLock.feedback },
		);
	}

	/** Drops the named handle from its vertex, as one edit. */
	private removeHandle(
		state: CanvasControllerState,
		objectId: string,
		target: VertexHandleTarget,
	): CanvasControllerState {
		const object = state.objects[objectId];
		const vertex = resolveHandleVertex(object, target);
		if (!isPoly(object) || vertex === null) {
			return state;
		}
		const newVertex = copyPolyVertex(vertex);
		delete newVertex[vertexHandleKeyOf(target.side)];
		const newPoints = [...object.points];
		newPoints[target.vertexIndex] = newVertex;
		const updatedObject = { ...object, points: newPoints };
		return commitEdit({
			...state,
			objects: { ...state.objects, [objectId]: updatedObject },
		});
	}
}
