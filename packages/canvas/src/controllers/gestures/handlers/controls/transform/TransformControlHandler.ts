import type { FrameKeyPoints } from "@jiscribe/geometry";
import {
	calcAffineTransformedPoint,
	calcFrameKeyPoints,
	degreesToRadians,
} from "@jiscribe/geometry";

import type { TransformAnchorType } from "./TransformAnchorType";
import { applyResizeSnap } from "./utils/applyResizeSnap";
import { calcAnchorResize } from "./utils/calcAnchorResize";
import { calcMultiSelectGroupBounds } from "./utils/calcMultiSelectGroupBounds";
import { calcTransformDragResize } from "./utils/calcTransformDragResize";
import { dropAutoHeightOnResize } from "./utils/dropAutoHeightOnResize";
import { handleRotationDrag } from "./utils/handleRotationDrag";
import { isUnchangedSinceDragStart } from "./utils/isUnchangedSinceDragStart";
import {
	calcMultiSelectGroupBoundsFromCache,
	createMultiSelectResizeBoundsCache,
} from "./utils/multiSelectResizeBoundsCache";
import { updateSingleGroupBounds } from "./utils/updateSingleGroupBounds";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { ResizeFloorState } from "../../../../../states/objects/base/TransformState";
import type { GroupState } from "../../../../../states/objects/primitives/group/GroupState";
import { keepDeclaredTurn } from "../../../../../states/objects/utils/carriesTurn";
import {
	readResizeFrame,
	type ResizeFrame,
} from "../../../../../states/objects/utils/readResizeFrame";
import { MIN_GROUP_DIMENSION } from "../../../../../states/utils/groupDimensions";
import { transformChildren } from "../../../../behaviors/base/GroupChildrenTransform";
import type {
	CanvasControllerState,
	SnapFeedback,
} from "../../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../../registries/ICanvasRegistries";
import { commitEditIfChanged } from "../../../../utils/commitEdit";
import { createCowObjects } from "../../../../utils/cowObjects";
import { closeStencilPopups } from "../../../../utils/uiState/closeStencilPopups";
import { ControlStrategy } from "../../../registry/ControlStrategy";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { claimDrag } from "../../../utils/claimDrag";
import { isSnapSuppressed } from "../../utils/snap/isSnapSuppressed";
import { writeDragFeedback } from "../../utils/writeDragFeedback";

/**
 * Handles transform-control operations (resize and rotation).
 *
 * Target format: data-id="transform", data-action="resize:<anchorType>" / "rotation"
 * Example: data-action="resize:bottomRight"
 */
export class TransformControlHandler extends ControlStrategy {
	supports(event: CanvasEvent): boolean {
		if (event.targetKind !== "control") {
			return false;
		}

		const targetAction = event.targetAction;
		if (!targetAction) {
			return false;
		}

		// Resize handles and the rotation handle of the transform frame
		return targetAction.startsWith("resize:") || targetAction === "rotation";
	}

	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		const targetAction = event.targetAction;
		if (!targetAction) {
			return state;
		}

		// Parse the anchor type from "resize:<anchorType>" / "rotation"
		const anchorType = (
			targetAction === "rotation"
				? "rotation"
				: targetAction.slice("resize:".length)
		) as TransformAnchorType;

		// Route to the appropriate handler based on the gesture type
		let nextState = state;

		if (event.type === "dragStart") {
			nextState = this.handleDragStart(nextState, event, anchorType);
		} else if (event.type === "drag") {
			nextState = this.handleDrag(nextState, event, anchorType, registries);
		} else if (event.type === "dragEnd") {
			nextState = this.handleDragEnd(nextState, event, anchorType, registries);
		}

		return nextState;
	}

	/**
	 * Handles drag start on a transform-control anchor.
	 */
	private handleDragStart(
		state: CanvasControllerState,
		event: CanvasEvent,
		anchorType: TransformAnchorType,
	): CanvasControllerState {
		// A drag that can move the bottom edge relative to the top one settles the
		// height of whatever was following its text, before the snapshot below is
		// read from for the rest of the gesture.
		const resize = calcTransformDragResize(state, event, anchorType);
		const fixedHeightState = dropAutoHeightOnResize(state, resize);
		const autoHeightDropped = fixedHeightState !== state;
		state = fixedHeightState;

		// For a multi-select resize, cache what the per-frame bounds derivation
		// needs so it never re-collects every leaf vertex (#215)
		let startSnapshot = state.drag?.startSnapshot;
		if (
			anchorType !== "rotation" &&
			startSnapshot?.multiSelectGroup &&
			state.selection.objectIds.length > 1
		) {
			startSnapshot = {
				...startSnapshot,
				multiSelectResizeBoundsCache: createMultiSelectResizeBoundsCache(
					state.selection.objectIds,
					startSnapshot.objects,
					startSnapshot.multiSelectGroup,
				),
			};
		}

		// The rotation writes the frame's angle every frame, so the angle it
		// started from is kept here for each frame to turn the vertices from
		// (handleRotationDrag)
		if (
			anchorType === "rotation" &&
			startSnapshot &&
			state.selectionPolyRotation != null
		) {
			startSnapshot = {
				...startSnapshot,
				selectionPolyRotation: state.selectionPolyRotation,
			};
		}

		return claimDrag(
			{
				...state,
				objectMenuOpenId: null,
				...closeStencilPopups(),
			},
			{
				kind: "transform",
				...(resize && { resize }),
				...(autoHeightDropped && { autoHeightDropped: true }),
			},
			{ edgeScroll: true, startSnapshot },
		);
	}

	/**
	 * Handles dragging on a transform-control anchor.
	 */
	private handleDrag(
		state: CanvasControllerState,
		event: CanvasEvent,
		anchorType: TransformAnchorType,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		// Rotation is handled separately
		if (anchorType === "rotation") {
			return handleRotationDrag(state, event, registries);
		}

		// Common preprocessing for resize handling
		const dragStartSnapshot = state.drag?.startSnapshot;
		if (!dragStartSnapshot) {
			return state;
		}

		// Determine the target frame (multiSelectGroup for multi-selection, the selected object for single selection)
		let startFrame: ResizeFrame | null = null;
		let selectedId: string | null = null;
		let isGroupTarget = false;
		const isMultiSelect = state.selection.objectIds.length > 1;

		if (isMultiSelect) {
			// For multi-selection, use multiSelectGroup
			const multiSelectGroup = dragStartSnapshot.multiSelectGroup;
			startFrame = multiSelectGroup ? readResizeFrame(multiSelectGroup) : null;
			isGroupTarget = startFrame !== null;
		} else if (state.selection.objectIds.length === 1) {
			// For single selection
			selectedId = state.selection.objectIds[0];
			const startObject = dragStartSnapshot.objects[selectedId];
			startFrame = startObject ? readResizeFrame(startObject) : null;
			isGroupTarget = startObject?.type === "group";
		}

		if (!startFrame) {
			return state;
		}

		// The floors are the live object's, not the snapshot's: a content-sized
		// type re-derives them every frame (a table's rows unwrap as its columns
		// widen), and a floor that dropped mid-drag has to let the frame through.
		// One that rose this frame is the type's to hold, from the edge the drag
		// keeps (ObjectContentResizeContext.resizedAxes).
		if (selectedId !== null) {
			// Read apart from the turn fields, which a frame never turned lacks.
			const liveObject = state.objects[selectedId] as
				(ObjectState & ResizeFloorState) | undefined;
			if (liveObject) {
				startFrame = {
					...startFrame,
					minWidth: liveObject.minWidth,
					minHeight: liveObject.minHeight,
				};
			}
		}

		// GroupState invariant: a group's width/height are divisors when scaling
		// its children (transformFrameByGroup), so a resize must never drive them
		// to 0 — floor the minimum dimensions before enforceResizeDimensions runs.
		if (isGroupTarget) {
			startFrame = {
				...startFrame,
				minWidth: Math.max(startFrame.minWidth ?? 0, MIN_GROUP_DIMENSION),
				minHeight: Math.max(startFrame.minHeight ?? 0, MIN_GROUP_DIMENSION),
			};
		}

		// Compute the inverse affine-transformed cursor position (in the object's local space)
		const radians = degreesToRadians(startFrame.rotation);

		// Get from keyPoints, or compute if absent
		const startFrameKeyPointsId = isMultiSelect
			? dragStartSnapshot.multiSelectGroup?.id
			: selectedId;
		const startFrameKeyPoints: FrameKeyPoints =
			(startFrameKeyPointsId &&
				dragStartSnapshot.keyPoints[startFrameKeyPointsId]) ||
			calcFrameKeyPoints(startFrame);

		const aspectRatio =
			startFrame.height !== 0 && startFrame.width !== 0
				? startFrame.width / startFrame.height
				: undefined;
		const lockAspectRatio = startFrame.lockAspectRatio ?? false;
		const doKeepProportion =
			(lockAspectRatio || event.mods.shift) && aspectRatio !== undefined;
		// A selection holding an object never turned is not flipped either: the
		// drag stops at the floor instead of crossing the opposite edge.
		const { turnAndFlip: canFlip } =
			dragStartSnapshot.allowedSelectionTransforms;

		// Anchor-specific resize calculation
		let resizeResult = calcAnchorResize(
			anchorType,
			startFrame,
			event.last.x,
			event.last.y,
			startFrameKeyPoints,
			radians,
			aspectRatio,
			doKeepProportion,
			canFlip,
		);

		if (!resizeResult) {
			return state;
		}

		// Snap correction
		let snapFeedback: SnapFeedback = { x: [], y: [] };

		if (dragStartSnapshot.snapCandidates && !isSnapSuppressed(event)) {
			// Snap candidates use the cached set of all objects from dragStart by reference only;
			// exclusions (selection + all descendants) are passed to findSnap as a Set and filtered internally.
			const snapped = applyResizeSnap({
				anchorType,
				startFrame,
				cursorX: event.last.x,
				cursorY: event.last.y,
				startFrameKeyPoints,
				radians,
				aspectRatio,
				doKeepProportion,
				canFlip,
				resizeResult,
				snapCandidates: dragStartSnapshot.snapCandidates,
				excludeIds: dragStartSnapshot.selectedIdsWithDescendants,
				zoom: state.viewport.zoom,
			});
			resizeResult = snapped.resizeResult;
			snapFeedback = snapped.snapFeedback;
		}

		const {
			width: newWidth,
			height: newHeight,
			inversedCenterX,
			inversedCenterY,
			scaleX: newScaleX,
			scaleY: newScaleY,
		} = resizeResult;

		// Transform the new center into world space
		const newCenter = calcAffineTransformedPoint(
			inversedCenterX,
			inversedCenterY,
			1,
			1,
			radians,
			startFrame.cx,
			startFrame.cy,
		);

		// Update the object/group with the new dimensions and center
		const updatedFrame = {
			...startFrame,
			width: Math.abs(newWidth),
			height: Math.abs(newHeight),
			cx: newCenter.x,
			cy: newCenter.y,
			scaleX: newScaleX,
			scaleY: newScaleY,
		};

		// Build the updated object map from dragStartSnapshot (COW view, #213)
		const updatedObjects = createCowObjects(dragStartSnapshot.objects);

		let nextState: CanvasControllerState;

		if (isMultiSelect) {
			// Multi-selection: transform each selected object relative to multiSelectGroup
			const startGroup = startFrame as GroupState;
			const updatedGroup: GroupState = {
				...startGroup,
				...updatedFrame,
			};

			const groupChildrenUpdates = transformChildren(
				startGroup,
				updatedGroup,
				startGroup,
				dragStartSnapshot.objects,
				registries.objectBehavior,
			);
			Object.assign(updatedObjects, groupChildrenUpdates);

			// Update multiSelectGroup as well
			nextState = writeDragFeedback(
				{ ...state, objects: updatedObjects, multiSelectGroup: updatedGroup },
				{ snapFeedback },
			);

			// Recompute the bounding box of multiSelectGroup (only this is updated during drag).
			// The dragStart cache derives it without re-collecting every leaf vertex (#215);
			// fall back to the full point collection when the cache is absent.
			const boundsCache = dragStartSnapshot.multiSelectResizeBoundsCache;
			const recalculatedBounds = boundsCache
				? calcMultiSelectGroupBoundsFromCache(
						boundsCache,
						nextState.objects,
						startGroup,
						updatedGroup,
						registries,
					)
				: calcMultiSelectGroupBounds(
						state.selection.objectIds,
						nextState.objects,
						registries,
						nextState.multiSelectGroup,
					);
			if (recalculatedBounds && nextState.multiSelectGroup) {
				nextState = {
					...nextState,
					multiSelectGroup: {
						...nextState.multiSelectGroup,
						...recalculatedBounds,
					},
				};
			}
		} else {
			// Single selection: update the selected object itself
			if (!selectedId) {
				return state;
			}

			const startObject = dragStartSnapshot.objects[selectedId];
			if (!startObject) {
				return state;
			}

			const updatedObject = keepDeclaredTurn(startObject, {
				...startObject,
				...updatedFrame,
			});
			updatedObjects[selectedId] = updatedObject;

			// If it is a group, also transform the child objects
			if (updatedObject.type === "group") {
				const groupChildrenUpdates = transformChildren(
					startObject as GroupState,
					updatedObject as GroupState,
					updatedObject as GroupState,
					dragStartSnapshot.objects,
					registries.objectBehavior,
				);
				Object.assign(updatedObjects, groupChildrenUpdates);
			}

			nextState = writeDragFeedback(
				{ ...state, objects: updatedObjects },
				{ snapFeedback },
			);

			// Only for a single group selection, update that group's own bounds (during drag).
			// Its ancestors are settled on release (groupFrameSettleStep).
			if (updatedObject.type === "group") {
				return updateSingleGroupBounds(nextState, selectedId);
			}
		}

		return nextState;
	}

	/**
	 * Handles drag end on a transform-control anchor. A release that leaves the
	 * document where the drag started (isUnchangedSinceDragStart) puts the objects back
	 * to the snapshot and commits nothing, unless the dragStart already edited the document
	 * (`autoHeightDropped`).
	 */
	private handleDragEnd(
		state: CanvasControllerState,
		event: CanvasEvent,
		anchorType: TransformAnchorType,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		const draggedState = this.handleDrag(state, event, anchorType, registries);
		const drag = state.drag;
		if (
			drag?.kind === "transform" &&
			!drag.autoHeightDropped &&
			isUnchangedSinceDragStart(draggedState, drag.startSnapshot, anchorType)
		) {
			return {
				...draggedState,
				objects: drag.startSnapshot.objects,
				multiSelectGroup: drag.startSnapshot.multiSelectGroup,
			};
		}
		return commitEditIfChanged(state, draggedState);
	}
}
