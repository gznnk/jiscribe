import { PRECISION } from "@jiscribe/doc/rules/rounding/precision";
import { roundToDecimal } from "@jiscribe/geometry";
import type { Point } from "@jiscribe/geometry";

import {
	isConnectorState,
	type ConnectorState,
} from "../../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState, SnapFeedback } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { collectConnectorVertexPoints } from "../../../utils/calcConnectorBoundingBox";
import { commitEditIfChanged } from "../../../utils/commitEdit";
import { createCowObjects } from "../../../utils/cowObjects";
import { writeDragFeedback } from "../../../utils/writeDragFeedback";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";
import { beginConnectorReshape } from "../utils/beginConnectorReshape";
import { isPerTargetInteraction } from "../utils/isPerTargetInteraction";
import { slideConnectorSegment } from "../utils/slideConnectorSegment";
import {
	buildSnapFeedback,
	findSnap,
	SNAP_THRESHOLD_PX,
} from "../utils/snap/findSnap";
import { isSnapSuppressed } from "../utils/snap/isSnapSuppressed";

const TARGET_ACTION_PREFIX = "segment-slide:";

/** The segment being dragged, resolved from the drag-start snapshot. */
type DraggedSegment = {
	/** The connector as it was when the drag started. */
	connector: ConnectorState;
	/** The coordinate the drag changes ("y" for a horizontal segment). */
	axis: "x" | "y";
	/** The path the drag started from, endpoints included. */
	path: Point[];
};

/**
 * Resolves the dragged segment from the drag-start snapshot, or null when the connector is gone,
 * the path cannot be resolved, the index is out of range, or the segment is not axis-aligned.
 */
const resolveSegment = (
	state: CanvasControllerState,
	registries: ICanvasRegistries,
	connectorId: string,
	segmentIndex: number,
): DraggedSegment | null => {
	const snapshot = state.drag?.startSnapshot;
	if (!snapshot) {
		return null;
	}

	const connector = snapshot.objects[connectorId];
	if (!isConnectorState(connector)) {
		return null;
	}

	const path = collectConnectorVertexPoints(
		connector,
		snapshot.objects,
		registries.objectOutline,
		registries.objectAnchorRegion,
		registries.objectExtraConnectPoints,
		registries.objectGeometryKey,
	);
	if (!path || segmentIndex > path.length - 2) {
		return null;
	}

	const start = path[segmentIndex];
	const end = path[segmentIndex + 1];
	if (start.y === end.y && start.x !== end.x) {
		return { connector, axis: "y", path };
	}
	if (start.x === end.x && start.y !== end.y) {
		return { connector, axis: "x", path };
	}
	return null;
};

/**
 * Moves the segment to the cursor along its free axis and rewrites the connector's vertices.
 *
 * The segment geometry is re-derived from the snapshot on every frame rather than captured at
 * dragStart, because the drawn path changes as the vertices move; resolving against the pristine
 * snapshot keeps each frame an independent function of the cursor.
 */
const handleDrag = (
	state: CanvasControllerState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
	connectorId: string,
	segmentIndex: number,
): CanvasControllerState => {
	const snapshot = state.drag?.startSnapshot;
	const segment = resolveSegment(state, registries, connectorId, segmentIndex);
	if (!snapshot || !segment) {
		return state;
	}

	// --- Snap correction, restricted to the axis the segment can move along ---
	let coordinate = segment.axis === "x" ? event.last.x : event.last.y;
	let snapFeedback: SnapFeedback = { x: [], y: [] };
	const snapCandidates = snapshot.snapCandidates;

	if (snapCandidates && !isSnapSuppressed(event)) {
		const result = findSnap(
			snapCandidates,
			SNAP_THRESHOLD_PX / state.viewport.zoom,
			segment.axis === "x" ? [coordinate] : [],
			segment.axis === "y" ? [coordinate] : [],
		);
		coordinate += segment.axis === "x" ? result.delta.x : result.delta.y;
		const x = segment.axis === "x" ? coordinate : segment.path[0].x;
		const y = segment.axis === "y" ? coordinate : segment.path[0].y;
		snapFeedback = buildSnapFeedback(
			{ left: x, right: x, top: y, bottom: y },
			result.xResult,
			result.yResult,
			snapCandidates,
		);
	}

	const updatedConnector: ConnectorState = {
		...segment.connector,
		points: slideConnectorSegment(
			segment.path,
			segmentIndex,
			segment.axis,
			roundToDecimal(coordinate, PRECISION.COORDINATE),
		).map((point) => ({
			x: roundToDecimal(point.x, PRECISION.COORDINATE),
			y: roundToDecimal(point.y, PRECISION.COORDINATE),
		})),
	};

	// COW view over the previous frame's map (rebased internally, #213)
	const updatedObjects = createCowObjects(state.objects);
	updatedObjects[connectorId] = updatedConnector;

	return writeDragFeedback(
		{ ...state, objects: updatedObjects },
		{ snapFeedback },
	);
};

/**
 * Handles dragging a segment of a right-angle connector across itself.
 *
 * Target: data-kind="connector", data-action="segment-slide:<segmentIndex>", indexing the drawn path
 * `[source, ...vertices, target]` (see ConnectorSegmentSlideHitAreas). It stays exclusive of its siblings
 * on the connector targetKind by the action it answers to: "segment-slide:" here, "segment-move:" for
 * the free straight drag (ConnectorSegmentMoveHandler), while ConnectorLabelDragHandler answers to
 * the label box's part address (isConnectorLabelPart), a box carrying no action; clicks go to
 * ConnectorClickHandler (#110).
 *
 * The drag writes the connector's vertices (see ConnectorDoc). A connector still routed by the
 * engine has none, so the first drag takes the corners it drew as the starting list — from then on
 * the stored vertices are the path, and the engine no longer has a say in it.
 */
export const ConnectorSegmentSlideHandler: GestureHandler = {
	supports(event: CanvasEvent): boolean {
		return (
			isPerTargetInteraction(event) &&
			event.targetKind === "connector" &&
			!!event.targetAction?.startsWith(TARGET_ACTION_PREFIX) &&
			(event.type === "dragStart" ||
				event.type === "drag" ||
				event.type === "dragEnd")
		);
	},

	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		const connectorId = event.targetId;
		const targetAction = event.targetAction;
		if (!connectorId || !targetAction) {
			return state;
		}

		const segmentIndex = parseInt(
			targetAction.slice(TARGET_ACTION_PREFIX.length),
			10,
		);
		if (isNaN(segmentIndex) || segmentIndex < 0) {
			return state;
		}

		if (event.type === "dragStart") {
			return beginConnectorReshape(state, connectorId);
		}
		if (event.type === "dragEnd") {
			const draggedState = handleDrag(
				state,
				event,
				registries,
				connectorId,
				segmentIndex,
			);
			return commitEditIfChanged(state, draggedState);
		}
		return handleDrag(state, event, registries, connectorId, segmentIndex);
	},
};
