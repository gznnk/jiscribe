import { isPoly } from "@jiscribe/doc";
import { isCurvedPolySegment, type Point } from "@jiscribe/geometry";

import type {
	CanvasControllerState,
	SnapFeedback,
} from "../../../../CanvasTypes";
import { claimDrag } from "../../../../utils/claimDrag";
import { commitEditIfChanged } from "../../../../utils/commitEdit";
import { createCowObjects } from "../../../../utils/cowObjects";
import { writeDragFeedback } from "../../../../utils/writeDragFeedback";
import { ControlStrategy } from "../../../registry/ControlStrategy";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { excludeCenterCandidates } from "../../utils/snap/excludeCenterCandidates";
import {
	buildSnapFeedback,
	findSnap,
	SNAP_THRESHOLD_PX,
} from "../../utils/snap/findSnap";
import { isSnapSuppressed } from "../../utils/snap/isSnapSuppressed";

/** Whether segment `segmentIndex` (the closing one included) of `points` is curved. */
const isInsertSegmentCurved = (
	points: readonly Point[],
	segmentIndex: number,
): boolean =>
	isCurvedPolySegment(
		points[segmentIndex],
		points[(segmentIndex + 1) % points.length],
	);

/**
 * Handles vertex-insert control operations (adding a vertex to a segment).
 *
 * Target format: data-id=<objectId>, data-action="vertex-insert:<segmentIndex>"
 * Example: data-action="vertex-insert:0" (the segment between points[0] and points[1])
 *
 * Behavior:
 * - dragStart: add a new vertex to the specified segment; a curved segment
 *   (isCurvedPolySegment) takes none, its handle not being drawn
 *   (calcVertexInsertHandles), and the whole drag then does nothing
 * - drag: move the newly added vertex
 * - dragEnd: commit the final position
 */
export class VertexInsertHandler extends ControlStrategy {
	supports(event: CanvasEvent): boolean {
		if (event.targetKind !== "control") {
			return false;
		}

		const targetAction = event.targetAction;
		if (!targetAction) {
			return false;
		}

		// Check whether it is a vertex-insert
		return targetAction.startsWith("vertex-insert:");
	}

	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
	): CanvasControllerState {
		// targetId = objectId, targetAction = "vertex-insert:<segmentIndex>"
		const objectId = event.targetId;
		const targetAction = event.targetAction;
		if (!objectId || !targetAction) {
			return state;
		}

		const segmentIndex = parseInt(
			targetAction.slice("vertex-insert:".length),
			10,
		);

		if (isNaN(segmentIndex) || segmentIndex < 0) {
			return state;
		}

		// Add a vertex on dragStart, then move that vertex on drag/dragEnd
		if (event.type === "dragStart") {
			return this.handleDragStart(state, event, objectId, segmentIndex);
		} else if (event.type === "drag") {
			return this.handleDrag(state, event, objectId, segmentIndex);
		} else if (event.type === "dragEnd") {
			return this.handleDragEnd(state, event, objectId, segmentIndex);
		}

		return state;
	}

	/**
	 * Handles drag start on the vertex-insert control.
	 * Adds a new vertex and updates the drag's start snapshot so the next drag event can reference it.
	 */
	private handleDragStart(
		state: CanvasControllerState,
		event: CanvasEvent,
		objectId: string,
		segmentIndex: number,
	): CanvasControllerState {
		const currentObject = state.objects[objectId];
		if (!isPoly(currentObject)) {
			return state;
		}

		if (segmentIndex < 0 || segmentIndex >= currentObject.points.length) {
			return state;
		}
		if (isInsertSegmentCurved(currentObject.points, segmentIndex)) {
			return state;
		}

		// Add a new vertex at the drag start position
		const newPosition: Point = { x: event.last.x, y: event.last.y };

		// Insert the vertex (added at the segmentIndex + 1 position)
		const newPoints = [...currentObject.points];
		newPoints.splice(segmentIndex + 1, 0, newPosition);

		const updatedObject = {
			...currentObject,
			points: newPoints,
		};

		// Create a new state with the updated objects
		const updatedObjects = {
			...state.objects,
			[objectId]: updatedObject,
		};

		// The drag's start snapshot takes the new vertex, so the drag event can reference it.
		// The object's own center moves with the new vertex, so it is dropped from this drag's candidates.
		const startSnapshot = state.drag?.startSnapshot;
		return claimDrag(
			{
				...state,
				objects: updatedObjects,
				// An insertion renumbers the vertices after it, so a picked one is dropped
				// rather than left addressing whoever took the number over.
				selection: { ...state.selection, part: null },
			},
			{ kind: "vertex" },
			{
				edgeScroll: true,
				startSnapshot: startSnapshot && {
					...startSnapshot,
					objects: updatedObjects,
					snapCandidates:
						startSnapshot.snapCandidates &&
						excludeCenterCandidates(startSnapshot.snapCandidates, objectId),
				},
			},
		);
	}

	/**
	 * Handles dragging on the vertex-insert control.
	 * Moves the newly added vertex (at the segmentIndex + 1 position).
	 */
	private handleDrag(
		state: CanvasControllerState,
		event: CanvasEvent,
		objectId: string,
		segmentIndex: number,
	): CanvasControllerState {
		const dragStartSnapshot = state.drag?.startSnapshot;
		if (!dragStartSnapshot) {
			return state;
		}

		// Get the start object from the start snapshot updated on dragStart
		// (the state including the newly added vertex)
		const startObject = dragStartSnapshot.objects[objectId];
		if (!isPoly(startObject)) {
			return state;
		}

		// The index of the newly added vertex is segmentIndex + 1
		const newVertexIndex = segmentIndex + 1;

		// Prevent writing to an out-of-range vertex index
		// (always in range if a vertex was inserted on dragStart)
		if (newVertexIndex >= startObject.points.length) {
			return state;
		}
		// Still curved here means the drag start inserted nothing, and the vertex
		// at newVertexIndex is one the shape already had.
		if (isInsertSegmentCurved(startObject.points, segmentIndex)) {
			return state;
		}

		// Snap correction
		let cursorX = event.last.x;
		let cursorY = event.last.y;
		const snapCandidates = dragStartSnapshot.snapCandidates;
		let snapFeedback: SnapFeedback = { x: [], y: [] };

		if (snapCandidates && !isSnapSuppressed(event)) {
			const zoom = state.viewport.zoom;
			const result = findSnap(
				snapCandidates,
				SNAP_THRESHOLD_PX / zoom,
				[cursorX],
				[cursorY],
			);
			cursorX += result.delta.x;
			cursorY += result.delta.y;
			const pointBBox = {
				left: cursorX,
				right: cursorX,
				top: cursorY,
				bottom: cursorY,
			};
			snapFeedback = buildSnapFeedback(
				pointBBox,
				result.xResult,
				result.yResult,
				snapCandidates,
			);
		}

		// Compute the new vertex position
		const newPosition: Point = { x: cursorX, y: cursorY };

		// Update the vertex position
		const newPoints = [...startObject.points];
		newPoints[newVertexIndex] = newPosition;

		const updatedObject = {
			...startObject,
			points: newPoints,
		};

		// COW view over the previous frame's map (rebased internally, #213)
		const updatedObjects = createCowObjects(state.objects);
		updatedObjects[objectId] = updatedObject;

		return writeDragFeedback(
			{ ...state, objects: updatedObjects },
			{ snapFeedback },
		);
	}

	/**
	 * Handles drag end on the vertex-insert control.
	 * Commits the final position; the ancestor group frames are the settling's
	 * (groupFrameSettleStep).
	 */
	private handleDragEnd(
		state: CanvasControllerState,
		event: CanvasEvent,
		objectId: string,
		segmentIndex: number,
	): CanvasControllerState {
		const draggedState = this.handleDrag(state, event, objectId, segmentIndex);
		return commitEditIfChanged(state, draggedState);
	}
}
