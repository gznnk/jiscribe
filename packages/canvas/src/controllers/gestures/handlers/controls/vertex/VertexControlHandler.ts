import { isClosedPoly, isPoly } from "@jiscribe/doc";
import { mapPolyVertex, type Point, type PolyVertex } from "@jiscribe/geometry";

import { VERTEX_PART_KIND } from "../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import { parsePartAddress } from "../../../../../rendering/objects/utils/partAddress";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type {
	CanvasControllerState,
	SnapFeedback,
} from "../../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../../registries/ICanvasRegistries";
import { claimDrag } from "../../../../utils/claimDrag";
import { closeStencilPopups } from "../../../../utils/closeStencilPopups";
import { commitEdit, commitEditIfChanged } from "../../../../utils/commitEdit";
import { createCowObjects } from "../../../../utils/cowObjects";
import { writeDragFeedback } from "../../../../utils/writeDragFeedback";
import { ControlStrategy } from "../../../registry/ControlStrategy";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { applyAxisLock } from "../../utils/axisLock";
import { selectPartByClick } from "../../utils/selectPartByClick";
import { excludeCenterCandidates } from "../../utils/snap/excludeCenterCandidates";
import {
	buildSnapFeedback,
	findSnap,
	SNAP_THRESHOLD_PX,
} from "../../utils/snap/findSnap";
import { isSnapSuppressed } from "../../utils/snap/isSnapSuppressed";

/**
 * The object a vertex handle names, when it is the sole selection. The handles
 * are drawn for the sole selected object only, so a handle naming another one
 * is stale DOM and addresses nothing.
 */
const readSoleSelectedObject = (
	state: CanvasControllerState,
	objectId: string,
): ObjectState | undefined => {
	const { objectIds } = state.selection;
	return objectIds.length === 1 && objectIds[0] === objectId
		? state.objects[objectId]
		: undefined;
};

/** Whether two vertices hold the same position and the same handles, by value. */
const isSameVertex = (a: PolyVertex, b: PolyVertex): boolean => {
	const isSameOffset = (p: Point | undefined, q: Point | undefined) =>
		p === undefined || q === undefined ? p === q : p.x === q.x && p.y === q.y;
	return (
		a.x === b.x &&
		a.y === b.y &&
		isSameOffset(a.handleIn, b.handleIn) &&
		isSameOffset(a.handleOut, b.handleOut)
	);
};

/**
 * Handles vertex control interactions: moving a vertex, or, with Alt held at
 * the drag's start on a type declaring `features.curve`, pulling a symmetric
 * pair of curve handles out of it while it stays put.
 *
 * Target format: data-id=<objectId>, data-part=vertexPart(<vertexIndex>)
 * Example: data-part="vertex:0"
 */
export class VertexControlHandler extends ControlStrategy {
	supports(event: CanvasEvent): boolean {
		return (
			event.targetKind === "control" &&
			parsePartAddress(event.targetPart)?.kind === VERTEX_PART_KIND
		);
	}

	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		const objectId = event.targetId;
		const targetPart = event.targetPart;
		if (!objectId || !targetPart) {
			return state;
		}

		// A click only addresses the vertex, so the whole of it — range check
		// included — is the shared part-click path.
		if (event.type === "click") {
			const targetObject = readSoleSelectedObject(state, objectId);
			if (!targetObject) {
				return state;
			}
			return selectPartByClick(
				state,
				targetObject,
				targetPart,
				registries.objectPartKind,
			);
		}

		// Only the drags read the id back as the index into `points`.
		const vertexIndex = parseInt(
			parsePartAddress(targetPart)?.partId ?? "",
			10,
		);
		if (isNaN(vertexIndex) || vertexIndex < 0) {
			return state;
		}

		if (event.type === "dragStart") {
			return event.mods.alt
				? (this.handlePullStart(
						state,
						objectId,
						targetPart,
						vertexIndex,
						registries,
					) ?? this.handleDragStart(state, objectId))
				: this.handleDragStart(state, objectId);
		}
		const isPulling =
			state.drag?.kind === "vertex" && state.drag.vertexMode === "pullHandles";
		if (event.type === "drag") {
			return isPulling
				? this.handlePullDrag(state, event, objectId, vertexIndex)
				: this.handleDrag(state, event, objectId, vertexIndex);
		}
		if (event.type === "dragEnd") {
			return isPulling
				? this.handlePullDragEnd(state, event, objectId, vertexIndex)
				: this.handleDragEnd(state, event, objectId, vertexIndex);
		}

		return state;
	}

	/**
	 * Starts pulling handles out of the vertex, picking it the way a click does
	 * so its handle knobs show once released. Null where the drag is not one
	 * (the type declares no curve, the object is not the sole selection, or the
	 * vertex is not there), which leaves it an ordinary vertex move.
	 */
	private handlePullStart(
		state: CanvasControllerState,
		objectId: string,
		targetPart: string,
		vertexIndex: number,
		registries: ICanvasRegistries,
	): CanvasControllerState | null {
		const targetObject = readSoleSelectedObject(state, objectId);
		if (
			targetObject?.features?.curve !== true ||
			!isPoly(targetObject) ||
			vertexIndex >= targetObject.points.length
		) {
			return null;
		}
		return claimDrag(
			{
				...selectPartByClick(
					state,
					targetObject,
					targetPart,
					registries.objectPartKind,
				),
				objectMenuOpenId: null,
				...closeStencilPopups(),
			},
			{ kind: "vertex", vertexMode: "pullHandles" },
			{ edgeScroll: true },
		);
	}

	/**
	 * A frame of pulling handles out of a vertex: the vertex keeps its place,
	 * `handleOut` points from it to the cursor and `handleIn` the opposite way.
	 * An open line's first `handleIn` and last `handleOut` bend nothing, so
	 * those are dropped rather than written. A cursor back on the vertex puts
	 * the vertex back as it was at the drag's start.
	 */
	private handlePullDrag(
		state: CanvasControllerState,
		event: CanvasEvent,
		objectId: string,
		vertexIndex: number,
	): CanvasControllerState {
		const startObject = state.drag?.startSnapshot.objects[objectId];
		if (!isPoly(startObject) || vertexIndex >= startObject.points.length) {
			return state;
		}
		const startVertex: PolyVertex = startObject.points[vertexIndex];

		// Shift locks the handle to an axis through the vertex; it is an offset,
		// not a place on the canvas, so nothing snaps
		const axisLock = applyAxisLock(startVertex, event.last, {
			shift: event.mods.shift,
			zoom: state.viewport.zoom,
			originSnap: false,
		});
		const offset: Point = {
			x: axisLock.point.x - startVertex.x,
			y: axisLock.point.y - startVertex.y,
		};

		let newVertex: PolyVertex = startVertex;
		if (offset.x !== 0 || offset.y !== 0) {
			const isClosed =
				startObject.features !== undefined &&
				isClosedPoly(startObject.features);
			const lastIndex = startObject.points.length - 1;
			newVertex = { x: startVertex.x, y: startVertex.y };
			if (isClosed || vertexIndex !== 0) {
				// `0 -` keeps a zero component +0
				newVertex.handleIn = { x: 0 - offset.x, y: 0 - offset.y };
			}
			if (isClosed || vertexIndex !== lastIndex) {
				newVertex.handleOut = offset;
			}
		}

		const newPoints = [...startObject.points];
		newPoints[vertexIndex] = newVertex;

		// COW view over the previous frame's map (rebased internally, #213)
		const updatedObject = { ...startObject, points: newPoints };
		const updatedObjects = createCowObjects(state.objects);
		updatedObjects[objectId] = updatedObject;

		return writeDragFeedback(
			{ ...state, objects: updatedObjects },
			{ axisLockFeedback: axisLock.feedback },
		);
	}

	/**
	 * Ends pulling handles out of a vertex: commits only when the vertex came
	 * out different from its start, compared by value since every frame writes
	 * a fresh object.
	 */
	private handlePullDragEnd(
		state: CanvasControllerState,
		event: CanvasEvent,
		objectId: string,
		vertexIndex: number,
	): CanvasControllerState {
		const startObject = state.drag?.startSnapshot.objects[objectId];
		const pulledState = this.handlePullDrag(
			state,
			event,
			objectId,
			vertexIndex,
		);
		const pulledObject = pulledState.objects[objectId];
		if (
			pulledState === state ||
			!isPoly(startObject) ||
			!isPoly(pulledObject)
		) {
			return pulledState;
		}
		return isSameVertex(
			startObject.points[vertexIndex],
			pulledObject.points[vertexIndex],
		)
			? pulledState
			: commitEdit(pulledState);
	}

	/**
	 * Handles the start of a drag on a vertex control.
	 * Drops the edited object's own center from this drag's snap candidates, since the
	 * center moves with the vertex; the drag-start cache is left untouched.
	 */
	private handleDragStart(
		state: CanvasControllerState,
		objectId: string,
	): CanvasControllerState {
		const startSnapshot = state.drag?.startSnapshot;
		return claimDrag(
			{
				...state,
				selection: { ...state.selection, part: null },
				objectMenuOpenId: null,
				...closeStencilPopups(),
			},
			{ kind: "vertex" },
			{
				edgeScroll: true,
				startSnapshot: startSnapshot?.snapCandidates && {
					...startSnapshot,
					snapCandidates: excludeCenterCandidates(
						startSnapshot.snapCandidates,
						objectId,
					),
				},
			},
		);
	}

	/**
	 * Handles a drag on a vertex control.
	 */
	private handleDrag(
		state: CanvasControllerState,
		event: CanvasEvent,
		objectId: string,
		vertexIndex: number,
	): CanvasControllerState {
		const dragStartSnapshot = state.drag?.startSnapshot;
		if (!dragStartSnapshot) {
			return state;
		}

		const startObject = dragStartSnapshot.objects[objectId];
		if (!isPoly(startObject)) {
			return state;
		}

		// Prevent writing to an out-of-range vertex index
		if (vertexIndex >= startObject.points.length) {
			return state;
		}

		const startPoint = startObject.points[vertexIndex];
		const zoom = state.viewport.zoom;

		// --- Axis lock via Shift ---
		// While axis-locked, a tiny free-axis displacement snaps to the starting vertex (crosshair guides).
		const axisLock = applyAxisLock(startPoint, event.last, {
			shift: event.mods.shift,
			zoom,
			originSnap: true,
		});
		const { lockedAxis, snapToOrigin } = axisLock;
		let cursorX = axisLock.point.x;
		let cursorY = axisLock.point.y;

		// --- Snap correction between objects (free axis only while axis-locked; skipped on origin snap) ---
		const snapCandidates = dragStartSnapshot.snapCandidates;
		let snapFeedback: SnapFeedback = { x: [], y: [] };

		if (snapCandidates && !isSnapSuppressed(event) && !snapToOrigin) {
			const result = findSnap(
				snapCandidates,
				SNAP_THRESHOLD_PX / zoom,
				lockedAxis === "x" ? [] : [cursorX],
				lockedAxis === "y" ? [] : [cursorY],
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

		// Update the vertex position; its handles are offsets and travel with it
		const newPoints = [...startObject.points];
		newPoints[vertexIndex] = mapPolyVertex(
			startPoint,
			() => newPosition,
			(offset) => offset,
		);

		const updatedObject = {
			...startObject,
			points: newPoints,
		};

		// COW view over the previous frame's map (rebased internally, #213)
		const updatedObjects = createCowObjects(state.objects);
		updatedObjects[objectId] = updatedObject;

		return writeDragFeedback(
			{ ...state, objects: updatedObjects },
			{ snapFeedback, axisLockFeedback: axisLock.feedback },
		);
	}

	/**
	 * Handles the end of a drag on a vertex control.
	 */
	private handleDragEnd(
		state: CanvasControllerState,
		event: CanvasEvent,
		objectId: string,
		vertexIndex: number,
	): CanvasControllerState {
		const draggedState = this.handleDrag(state, event, objectId, vertexIndex);
		return commitEditIfChanged(state, draggedState);
	}
}
