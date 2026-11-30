import {
	calcFrameKeyPoints,
	calcKeyPointsBoundingBox,
	isTransformedFrame,
} from "@jiscribe/geometry";
import type {
	FrameKeyPoints,
	Point,
	TransformedFrame,
} from "@jiscribe/geometry";

import { getGroupAncestors } from "./utils/getAncestors";
import type { ObjectPartKindRegistry } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import {
	parsePartAddress,
	readTextSlotPart,
} from "../../../../rendering/objects/utils/partAddress";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { isTextStyleState } from "../../../../states/objects/base/TextStyleState";
import {
	readRichTextSlot,
	resolveTextSlotId,
} from "../../../../states/objects/types/TextSlots";
import type {
	AxisLockFeedback,
	CanvasControllerState,
	FlowDropDrag,
	SnapFeedback,
} from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../../../selection/readers/createMultiSelectGroup";
import { determineClickSelection } from "../../../selection/writers/determineClickSelection";
import { selectObjectByClick } from "../../../selection/writers/selectObjectByClick";
import { selectTextSlot } from "../../../selection/writers/selectTextSlot";
import { applyFlowDrop } from "../../../utils/applyFlowDrop";
import { buildSelectedIdsWithDescendants } from "../../../utils/buildSelectedIdsWithDescendants";
import { claimDrag } from "../../../utils/claimDrag";
import { closeStencilPopups } from "../../../utils/closeStencilPopups";
import { commitEditIfChanged } from "../../../utils/commitEdit";
import {
	classifyFlowDragSelection,
	collectFlowIds,
	isEachStackableInFlow,
	resolveFlowDropTarget,
} from "../../../utils/flowDrop";
import { moveSelection } from "../../../utils/moveSelection";
import { updateAffectedGroupBounds } from "../../../utils/updateAffectedGroupBounds";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";
import { calcLockedAxis, ORIGIN_SNAP_PX } from "../utils/axisLock";
import { commitTextEditUnlessTouchPress } from "../utils/commitTextEditUnlessTouchPress";
import { isPerTargetInteraction } from "../utils/isPerTargetInteraction";
import { selectPartByClick } from "../utils/selectPartByClick";
import {
	buildSnapFeedback,
	findSnap,
	SNAP_THRESHOLD_PX,
} from "../utils/snap/findSnap";
import { isSnapSuppressed } from "../utils/snap/isSnapSuppressed";
import { togglePartByClick } from "../utils/togglePartByClick";

/**
 * Moves the focus of the active range (the last one) to the part a Shift-click
 * landed on, its anchor staying where it is. Only a part of the kind already
 * picked, on the object that is the whole selection, extends; anything else is
 * no extension and is left to the object-level path.
 *
 * Not committed: a selection change is no edit of the document.
 *
 * @param state - Current canvas controller state
 * @param object - The object the click landed on, as the entry from
 *   `state.objects`
 * @param targetPart - The pressed element's [data-part]; untrusted DOM text,
 *   honored only once its kind is the picked one and its id passes that kind's
 *   `has`
 * @param objectPartKind - The registry the kind and the id are checked against
 * @returns The state with the focus moved, `state` itself when the focus already
 *   is that part, or null when the click is no extension
 */
const extendPartRange = (
	state: CanvasControllerState,
	object: ObjectState,
	targetPart: string | undefined,
	objectPartKind: ObjectPartKindRegistry,
): CanvasControllerState | null => {
	const { objectIds, part } = state.selection;
	const address = parsePartAddress(targetPart);
	if (
		part === null ||
		objectIds.length !== 1 ||
		objectIds[0] !== object.id ||
		address === null ||
		address.kind !== part.kind
	) {
		return null;
	}
	const definition = objectPartKind.get(object.type, address.kind);
	if (definition === undefined || !definition.has(object, address.partId)) {
		return null;
	}

	const activeRange = part.ranges[part.ranges.length - 1];
	if (activeRange.focusId === address.partId) {
		return state;
	}
	// What the menu acts on moves with the range, so the open submenu closes just
	// as it does on a plain part click (selectPartByClick).
	return {
		...state,
		selection: {
			...state.selection,
			part: {
				kind: part.kind,
				ranges: [
					...part.ranges.slice(0, -1),
					{ anchorId: activeRange.anchorId, focusId: address.partId },
				],
			},
		},
		objectMenuOpenId: null,
		...closeStencilPopups(),
	};
};

/**
 * Handles dragging an object.
 * Resolves each shape's moveByDelta dynamically via the registry.
 */
function handleObjectDrag(
	canvasState: CanvasControllerState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
): CanvasControllerState {
	const { delta, mods } = event;
	const dragStartSnapshot = canvasState.drag?.startSnapshot;
	if (!dragStartSnapshot) {
		return canvasState;
	}

	const eventStartObjects = dragStartSnapshot.objects;
	const selectedIds = canvasState.selection.objectIds;
	const { drag: currentDrag } = canvasState;
	if (currentDrag?.kind === "move" && currentDrag.isMoveBlocked === true) {
		return canvasState;
	}

	// Where a release would drop what is moved: decided by the pointer, whatever a
	// snap or an axis lock does to the shapes.
	const flowDropDrag =
		currentDrag?.kind === "move" ? currentDrag.flowDrop : undefined;
	const flowDrop: FlowDropDrag | undefined =
		flowDropDrag === undefined
			? undefined
			: {
					...flowDropDrag,
					target: resolveFlowDropTarget({
						pointer: event.last,
						isAltHeld: mods.alt,
						flowIds: flowDropDrag.flowIds,
						movedIds: selectedIds,
						isMovedStackable: flowDropDrag.isMovedStackable,
						objects: eventStartObjects,
					}),
				};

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

	// A flow places what drops into it, so nothing snaps on the way there.
	if (
		snapSourceKeyPoints &&
		!isSnapSuppressed(event) &&
		!snapToOrigin &&
		(flowDrop?.target ?? null) === null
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
			// the drop target is the frame's own.
			drag: { ...drag, snapFeedback, axisLockFeedback, flowDrop },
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
						...drag,
						snapFeedback,
						axisLockFeedback,
						flowDrop,
						movePreview: {
							delta: adjustedDelta,
							translatedIds,
							startObjects: eventStartObjects,
						},
					}
				: drag,
	};

	// Move multiSelectGroup in sync as well (only when multi-selection is maintained during the drag)
	if (canvasState.multiSelectGroup && movedMultiSelectGroup) {
		nextState.multiSelectGroup = movedMultiSelectGroup;
	}

	return nextState;
}

/**
 * Handles selection at the start of a drag.
 */
function handleObjectDragStart(
	canvasState: CanvasControllerState,
	targetObject: ObjectState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
): CanvasControllerState {
	const { id } = targetObject;
	const { mods } = event;

	// Determine the selection state
	const isCurrentlySelected = canvasState.selection.objectIds.includes(id);
	const ancestors = getGroupAncestors(canvasState, id);
	const isAncestorSelected = ancestors.some((ancestorId) =>
		canvasState.selection.objectIds.includes(ancestorId),
	);

	let selectedIds: readonly string[];
	let newMultiSelectGroup = canvasState.multiSelectGroup;
	// The multiSelectGroup and keyPoints updates to set on the drag's start snapshot
	let eventStartMultiSelectGroup =
		canvasState.drag?.startSnapshot.multiSelectGroup ?? null;
	let keyPoints = canvasState.drag?.startSnapshot.keyPoints ?? {};

	if (isCurrentlySelected || isAncestorSelected) {
		// Already selected: keep the current selection
		selectedIds = canvasState.selection.objectIds;
	} else {
		// Not selected: apply hierarchical selection logic
		const newSelection = determineClickSelection(
			targetObject,
			canvasState,
			mods,
		);
		selectedIds = newSelection ?? canvasState.selection.objectIds;

		// Create/update multiSelectGroup as the number of selected shapes increases
		const eventStartObjects =
			canvasState.drag?.startSnapshot.objects ?? canvasState.objects;
		newMultiSelectGroup =
			selectedIds.length > 1
				? createMultiSelectGroup(
						selectedIds,
						eventStartObjects,
						registries,
						canvasState.multiSelectGroup,
					)
				: null;
		eventStartMultiSelectGroup = newMultiSelectGroup;

		// Also add the keyPoints of the new multiSelectGroup
		if (newMultiSelectGroup && isTransformedFrame(newMultiSelectGroup)) {
			keyPoints = {
				...keyPoints,
				[newMultiSelectGroup.id]: calcFrameKeyPoints(
					newMultiSelectGroup as TransformedFrame,
				),
			};
		}
	}

	// Re-cache the exclusion set with the selection finalized after dragStart
	// (refresh the snapshot if the selection changed from what it was when handleGesture was built)
	const startSnapshot = canvasState.drag?.startSnapshot;

	// What the release may do about flows is settled with the selection, once per
	// drag; the frames read it off the drag rather than walk the selection again.
	const startObjects = startSnapshot?.objects ?? canvasState.objects;
	const flowSelection = classifyFlowDragSelection(selectedIds, startObjects);
	const flowDrop: FlowDropDrag | undefined =
		flowSelection === "drop"
			? {
					flowIds: collectFlowIds(canvasState.rootIds, startObjects),
					isMovedStackable: isEachStackableInFlow(selectedIds, startObjects),
					target: null,
				}
			: undefined;
	// A flow would pull back a child moved with something no drop takes, so such a
	// drag moves nothing.
	const isMoveBlocked = flowSelection === "blocked";

	// Update the selection state and enable edge scrolling
	const nextState = claimDrag(
		{
			...canvasState,
			// The picked part goes with the object selection that carried it.
			selection: { objectIds: selectedIds, part: null },
			multiSelectGroup: newMultiSelectGroup,
			// Close the object menu dropdown at drag start
			objectMenuOpenId: null,
			...closeStencilPopups(),
		},
		{
			kind: "move",
			...(flowDrop === undefined ? {} : { flowDrop }),
			...(isMoveBlocked ? { isMoveBlocked } : {}),
		},
		{
			edgeScroll: true,
			startSnapshot: startSnapshot && {
				...startSnapshot,
				multiSelectGroup: eventStartMultiSelectGroup,
				keyPoints,
				selectedIdsWithDescendants: buildSelectedIdsWithDescendants(
					selectedIds,
					startSnapshot.objects,
				),
			},
		},
	);

	// Run the drag handling
	return handleObjectDrag(nextState, event, registries);
}

/**
 * Handles the end of a drag. A drag that may drop into a flow puts what it moved
 * where the release takes it (applyFlowDrop); one that brought children back to
 * the places they came from changes nothing and records nothing.
 */
function handleObjectDragEnd(
	canvasState: CanvasControllerState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
): CanvasControllerState {
	let draggedState = handleObjectDrag(canvasState, event, registries);
	const { drag } = draggedState;
	if (drag?.kind === "move" && drag.flowDrop !== undefined) {
		const drop = applyFlowDrop(
			draggedState.objects,
			draggedState.rootIds,
			drag.startSnapshot.objects,
			draggedState.selection.objectIds,
			drag.flowDrop.target,
		);
		if (drop.kind === "returned") {
			return {
				...canvasState,
				objects: drag.startSnapshot.objects,
				multiSelectGroup: drag.startSnapshot.multiSelectGroup,
			};
		}
		if (drop.kind === "restacked") {
			draggedState = {
				...draggedState,
				objects: drop.objects,
				rootIds: drop.rootIds,
			};
		}
	}
	const committedState = commitEditIfChanged(canvasState, draggedState);
	return updateAffectedGroupBounds(
		committedState,
		committedState.selection.objectIds,
	);
}

/**
 * Handles events that occur on objects (not on canvas).
 * This is the main entry point for object-level event handling.
 *
 * Shape-agnostic, since each shape's handling is resolved dynamically via the registry.
 *
 * Note: the drag's start snapshot is frozen by handleGesture(); this handler only
 * patches it at dragStart (the committed text edit, the finalized selection).
 */
export const ObjectEventHandler: GestureHandler = {
	supports(event: CanvasEvent): boolean {
		return event.targetKind === "object" && isPerTargetInteraction(event);
	},

	handle(state, event, registries) {
		// Any event that reaches this handler is outside the text-editing overlay
		// (the overlay covers the edited shape's bbox and is gesture-excluded), so a
		// pending edit is committed first, like any outside tap — deferred only for
		// a touch press (see commitTextEditUnlessTouchPress).
		let nextState = commitTextEditUnlessTouchPress(state, event, registries);

		const targetObjectId = event.targetId;
		if (!targetObjectId) {
			return nextState;
		}

		const targetObject = nextState.objects[targetObjectId];
		if (!targetObject) {
			return nextState;
		}

		// Handle Pointer Down
		if (event.type === "pressed") {
			// Close the context menu on press
			nextState = {
				...nextState,
				contextMenuPosition: null,
			};
		}

		// Handle the click event
		if (event.type === "click") {
			// Over a part of the kind already picked, Shift grows that range and
			// Ctrl / Meta (with or without Shift) toggle the part, for a kind that
			// takes several (`multiPick`). Left to selectObjectByClick they would
			// instead deselect the object, which the modifier cannot mean while the
			// pointer is aimed one level below it. Any other modified click keeps
			// toggling the object.
			if (event.mods.ctrl || event.mods.meta) {
				const toggled = togglePartByClick(
					nextState,
					targetObject,
					event.targetPart,
					registries.objectPartKind,
				);
				if (toggled !== null) {
					return toggled;
				}
			} else if (event.mods.shift) {
				const extended = extendPartRange(
					nextState,
					targetObject,
					event.targetPart,
					registries.objectPartKind,
				);
				if (extended !== null) {
					return extended;
				}
			}
			const afterClick = selectObjectByClick(
				nextState,
				targetObject,
				event.mods,
				registries,
			);
			// A click that leaves the selection as it was, on the object that is already
			// the whole selection, addresses a part inside it instead. Any modifier
			// belongs to selection editing, so it is left to selectObjectByClick
			// alone.
			const addressesPart =
				afterClick === nextState &&
				!event.mods.ctrl &&
				!event.mods.meta &&
				!event.mods.shift &&
				!event.mods.alt &&
				nextState.selection.objectIds.length === 1 &&
				nextState.selection.objectIds[0] === targetObject.id;
			if (!addressesPart) {
				return afterClick;
			}
			return selectPartByClick(
				afterClick,
				targetObject,
				event.targetPart,
				registries.objectPartKind,
			);
		}

		// Handle the double-click event
		if (event.type === "doubleClick") {
			// Start text editing only for shapes that have text (features.text, in
			// either shape). isTextStyleState is a loose guard that only checks whether
			// the text attributes are consistent, so it also lets through shapes with no
			// text at all (svg / polyline / polygon, etc.). Treat the same features.text
			// the style tables gate the text intents with (textStyleTable) as
			// authoritative.
			const features = targetObject.features;
			if (features?.text !== undefined && isTextStyleState(targetObject)) {
				// The pressed element's [data-part] names the slot. It comes from the
				// DOM, so resolveTextSlotId honors it only when it matches a slot and
				// otherwise opens the first.
				const slotId = resolveTextSlotId(
					targetObject.text,
					readTextSlotPart(event.targetPart),
				);
				if (slotId === undefined) {
					return nextState;
				}
				return {
					...nextState,
					// The slot being edited is the selection (see CanvasMode): the
					// click that precedes the double-click only selects the object, and
					// leaves the slot unselected unless the object already was the whole
					// selection (selectPartByClick).
					selection: selectTextSlot(nextState.selection, targetObject, slotId),
					// The preceding click is a no-op on a member of a multi-selection, so
					// the group it leaves behind is dropped with the selection it wrapped.
					multiSelectGroup: null,
					// The click that precedes the double-click leaves an already-selected
					// slot untouched, so the submenu open over it is closed here, and so
					// is a shape picker, which would take the editor's Escape.
					objectMenuOpenId: null,
					...closeStencilPopups(),
					mode: {
						kind: "textEdit",
						draft: {
							text: readRichTextSlot(targetObject.text, slotId),
						},
					},
				};
			}
			return nextState;
		}

		// Handle the drag events
		const objectStartState =
			nextState.drag?.startSnapshot.objects[targetObjectId];
		if (!objectStartState) {
			return nextState;
		}

		if (event.type === "dragStart") {
			return handleObjectDragStart(
				nextState,
				objectStartState,
				event,
				registries,
			);
		} else if (event.type === "drag") {
			return handleObjectDrag(nextState, event, registries);
		} else if (event.type === "dragEnd") {
			return handleObjectDragEnd(nextState, event, registries);
		}

		return nextState;
	},
};
