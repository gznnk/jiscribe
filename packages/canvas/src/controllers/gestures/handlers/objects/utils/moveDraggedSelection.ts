import { calcKeyPointsBoundingBox } from "@jiscribe/geometry";
import type { FrameKeyPoints, Point } from "@jiscribe/geometry";

import type {
	AxisLockFeedback,
	CanvasControllerState,
	CanvasDragDetail,
	SnapFeedback,
} from "../../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../../registries/ICanvasRegistries";
import { moveSelection } from "../../../../utils/moveSelection";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { calcLockedAxis, ORIGIN_SNAP_PX } from "../../utils/axisLock";
import {
	buildSnapFeedback,
	findSnap,
	SNAP_THRESHOLD_PX,
} from "../../utils/snap/findSnap";
import { isSnapSuppressed } from "../../utils/snap/isSnapSuppressed";

/**
 * What a move drag handler adds to the move drag's detail on a frame, beside the
 * preview this computation writes; whatever a frame leaves out is gone from the
 * detail on that frame.
 */
export type MoveDragDetailExtras = Omit<
	Extract<CanvasDragDetail, { kind: "move" }>,
	"kind" | "movePreview"
>;

/** How a move drag handler has one frame computed (moveDraggedSelection). */
export type MoveDraggedSelectionOptions = {
	/** Whether this frame skips the snap, as if Ctrl were held; false snaps as usual. */
	isSnapOff: boolean;
	/** Written onto the move drag's detail, on the frame that moves nothing too; omitted, the detail carries none. */
	detailExtras?: MoveDragDetailExtras;
};

/**
 * One frame of a move drag: the selection moved from the drag's start snapshot by
 * the cumulative delta, under the axis lock and the snap. Resolves each shape's
 * moveByDelta dynamically via the registry. The move drag's detail is rebuilt from
 * the frame alone (the previous frame's is not carried over); a drag of another
 * kind keeps its detail.
 *
 * @param canvasState - The state at the frame; returned as is when no drag is open
 * @param event - The drag event; its delta is measured from the drag's start
 * @param registries - The per-canvas registry contract the shapes are moved through
 * @param options - What the calling handler changes about the frame; see {@link MoveDraggedSelectionOptions}
 */
export const moveDraggedSelection = (
	canvasState: CanvasControllerState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
	{ isSnapOff, detailExtras }: MoveDraggedSelectionOptions,
): CanvasControllerState => {
	const { delta, mods } = event;
	const dragStartSnapshot = canvasState.drag?.startSnapshot;
	if (!dragStartSnapshot) {
		return canvasState;
	}

	const eventStartObjects = dragStartSnapshot.objects;
	const selectedIds = canvasState.selection.objectIds;

	// --- Axis lock via Shift ---
	// The axis comes from calcLockedAxis on the cumulative delta, so the lock
	// follows if the dominant direction swaps during the drag.
	const lockedAxis = mods.shift ? calcLockedAxis(delta) : null;

	const zoom = canvasState.viewport.zoom;

	// While axis-locked, if the free axis (the moving side) has only a slight movement, snap to the start position.
	// To indicate alignment with the start position via both-axis guides, feedback is set on both axes later.
	const freeAxisDelta = lockedAxis === "x" ? delta.y : delta.x;
	const snapToOrigin =
		lockedAxis !== null && Math.abs(freeAxisDelta) <= ORIGIN_SNAP_PX / zoom;

	const constrainedDelta: Point = snapToOrigin
		? { x: 0, y: 0 }
		: {
				x: lockedAxis === "x" ? 0 : delta.x,
				y: lockedAxis === "y" ? 0 : delta.y,
			};

	// --- Snap correction ---
	let adjustedDelta = constrainedDelta;
	let snapFeedback: SnapFeedback = { x: [], y: [] };

	// Snap candidates use the cached set of all objects from dragStart by reference only.
	// Exclusions (selection + all descendants) are not filtered out of the array; a Set is passed to findSnap and filtered internally.
	const snapCandidates = dragStartSnapshot.snapCandidates;
	const excludeIds = dragStartSnapshot.selectedIdsWithDescendants;
	const snapSourceId =
		selectedIds.length > 1
			? dragStartSnapshot.multiSelectGroup?.id
			: selectedIds[0];
	const snapSourceKeyPoints: FrameKeyPoints | undefined = snapSourceId
		? dragStartSnapshot.keyPoints[snapSourceId]
		: undefined;

	if (
		snapSourceKeyPoints &&
		!isSnapSuppressed(event) &&
		!snapToOrigin &&
		!isSnapOff
	) {
		const bbox = calcKeyPointsBoundingBox(snapSourceKeyPoints);
		const selectedBBox = {
			left: bbox.left + constrainedDelta.x,
			right: bbox.right + constrainedDelta.x,
			top: bbox.top + constrainedDelta.y,
			bottom: bbox.bottom + constrainedDelta.y,
		};

		// Include the center (midpoint) in the drag-side edge values too, to enable center↔center / center↔edge snapping
		const selectedCenterX = (selectedBBox.left + selectedBBox.right) / 2;
		const selectedCenterY = (selectedBBox.top + selectedBBox.bottom) / 2;
		// To keep the locked axis unmoved even by snap correction, empty that axis's edge values to skip it
		const result = findSnap(
			snapCandidates,
			SNAP_THRESHOLD_PX / zoom,
			lockedAxis === "x"
				? []
				: [selectedBBox.left, selectedCenterX, selectedBBox.right],
			lockedAxis === "y"
				? []
				: [selectedBBox.top, selectedCenterY, selectedBBox.bottom],
			excludeIds,
		);
		adjustedDelta = {
			x: constrainedDelta.x + result.delta.x,
			y: constrainedDelta.y + result.delta.y,
		};
		const actualBBox = {
			left: selectedBBox.left + result.delta.x,
			right: selectedBBox.right + result.delta.x,
			top: selectedBBox.top + result.delta.y,
			bottom: selectedBBox.bottom + result.delta.y,
		};
		snapFeedback = buildSnapFeedback(
			actualBBox,
			result.xResult,
			result.yResult,
			snapCandidates,
			excludeIds,
		);
	}

	// --- Shift axis-lock feedback ---
	// Determine the position of the guide line (a line spanning the whole viewport) indicating the movable axis direction.
	// Normally one line depending on the locked axis (vertical move = vertical line x / horizontal move = horizontal line y).
	// During origin snap, both axes (x and y) are shown to indicate alignment with the start position.
	// The actual drawing is handled by the dedicated AxisLockGuide component.
	let axisLockFeedback: AxisLockFeedback | null = null;
	if (lockedAxis && snapSourceKeyPoints) {
		const baseBBox = calcKeyPointsBoundingBox(snapSourceKeyPoints);
		const centerX = (baseBBox.left + baseBBox.right) / 2;
		const centerY = (baseBBox.top + baseBBox.bottom) / 2;
		if (snapToOrigin) {
			axisLockFeedback = { x: centerX, y: centerY };
		} else if (lockedAxis === "y") {
			// Horizontal move: horizontal line through the center Y
			axisLockFeedback = { y: centerY };
		} else {
			// Vertical move: vertical line through the center X
			axisLockFeedback = { x: centerX };
		}
	}

	const { drag } = canvasState;

	// A frame landing on the delta the previous one moved by (held by a snap, or
	// moved along the locked axis's normal) moves nothing: the previous frame's
	// objects, preview and multiSelectGroup stand, so everything keyed on their
	// identity (the renderer's memos, the label backdrops) has nothing to redo.
	const previousMovePreview =
		drag?.kind === "move" ? drag.movePreview : undefined;
	if (
		drag?.kind === "move" &&
		previousMovePreview !== undefined &&
		previousMovePreview.startObjects === eventStartObjects &&
		previousMovePreview.delta.x === adjustedDelta.x &&
		previousMovePreview.delta.y === adjustedDelta.y
	) {
		return {
			...canvasState,
			// The pointer may have moved where the shapes did not (an axis lock), so
			// what the frame carries on the detail is its own.
			drag: {
				kind: "move",
				movePreview: previousMovePreview,
				...detailExtras,
				startSnapshot: drag.startSnapshot,
				snapFeedback,
				axisLockFeedback,
				edgeScrollEnabled: drag.edgeScrollEnabled,
			},
		};
	}

	// --- Move all selected objects by adjustedDelta (shared with nudge move) ---
	// Dragging moves by the cumulative delta from the drag-start snapshot as the source.
	// Parent group bounds updates are done together on dragEnd, not here.
	const eventStartMultiSelectGroup = dragStartSnapshot.multiSelectGroup;
	const {
		objects: updatedObjects,
		multiSelectGroup: movedMultiSelectGroup,
		translatedIds,
	} = moveSelection({
		selectedIds,
		srcObjects: eventStartObjects,
		srcMultiSelectGroup: eventStartMultiSelectGroup,
		delta: adjustedDelta,
		objectBehavior: registries.objectBehavior,
	});

	const nextState: CanvasControllerState = {
		...canvasState,
		objects: updatedObjects,
		// Lets the renderer draw the translated objects from their start states
		// (see MovePreview); the state above stays the truth for everything else.
		drag:
			drag?.kind === "move"
				? {
						kind: "move",
						movePreview: {
							delta: adjustedDelta,
							translatedIds,
							startObjects: eventStartObjects,
						},
						...detailExtras,
						startSnapshot: drag.startSnapshot,
						snapFeedback,
						axisLockFeedback,
						edgeScrollEnabled: drag.edgeScrollEnabled,
					}
				: drag,
	};

	// Move multiSelectGroup in sync as well (only when multi-selection is maintained during the drag)
	if (canvasState.multiSelectGroup && movedMultiSelectGroup) {
		nextState.multiSelectGroup = movedMultiSelectGroup;
	}

	return nextState;
};
