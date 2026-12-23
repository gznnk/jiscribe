import { PRECISION } from "@jiscribe/doc";
import { isPointInBoundingBox, roundToDecimal } from "@jiscribe/geometry";

import { calcPannedViewport } from "./utils/calcPannedViewport";
import { collectIdsInArea } from "./utils/collectIdsInArea";
import { handlePanOnlyGesture } from "./utils/handlePanOnlyGesture";
import { handlePathDrawGesture } from "./utils/handlePathDrawGesture";
import { lockAndSnapDrawPoint } from "./utils/lockAndSnapDrawPoint";
import { selectContextMenuTarget } from "./utils/selectContextMenuTarget";
import { requestLeaveCanvas } from "../../../commands/view/utils/requestLeaveCanvas";
import { createMultiSelectGroup } from "../../../selection/readers/createMultiSelectGroup";
import { getSelectedConnectorId } from "../../../selection/readers/getSelectedConnectorId";
import { commitTextEditIfNeeded } from "../../../textEdit/commitTextEditIfNeeded";
import { readZoomRange } from "../../../utils/camera/readZoomRange";
import { clampZoom, roundZoom } from "../../../utils/camera/zoom";
import { commitEdit } from "../../../utils/commitEdit";
import { calcEnteredCanvasRegion } from "../../../utils/enteredCanvas/calcEnteredCanvasRegion";
import {
	closeStencilPopups,
	isAnyStencilPopupOpen,
} from "../../../utils/uiState/closeStencilPopups";
import { EMPTY_SELECTION } from "../../../utils/uiState/emptySelection";
import { isDrawingPath } from "../../../utils/uiState/isDrawingPath";
import { NORMAL_MODE } from "../../../utils/uiState/normalMode";
import { isPanKeyPan } from "../../../utils/uiState/panKeyState";
import { isPreviewing } from "../../../utils/uiState/previewState";
import type { GestureHandler } from "../../registry/GestureHandlerTypes";
import { claimDrag } from "../../utils/claimDrag";
import { autoSelectParentGroups } from "../utils/autoSelectParentGroups";
import { commitTextEditIntoDragSnapshot } from "../utils/commitTextEditIntoDragSnapshot";
import { isAdditiveSelectionMod } from "../utils/isAdditiveSelectionMod";
import { writeDragFeedback } from "../utils/writeDragFeedback";

/**
 * Handles events that occur on the canvas.
 * Middle- and right-button interactions are also treated as canvas-level
 * behavior so grab-scroll and context menus work consistently above objects
 * and controls. Middle button pans only; right button pans and opens the
 * context menu — selecting the shape it landed on first, so the menu acts on
 * what was pointed at (selectContextMenuTarget). On touch, a one-finger
 * background drag pans as well (area selection stays mouse-only for now). In
 * preview a drag with any button pans and nothing else is done, and so does a
 * primary-button press while Space is held (handlePanOnlyGesture). Placing a
 * polyline's or polygon's vertices one click at a time, hovers included, is
 * handlePathDrawGesture's. Inside a canvas object, a double-click on empty canvas
 * outside its frame leaves it.
 */
export const CanvasEventHandler: GestureHandler = {
	supports(event): boolean {
		return (
			event.targetKind === "canvas" ||
			event.button === 1 ||
			event.button === 2 ||
			// Like right-button events, a long press and a hover are canvas-level
			// wherever they land (per-target handlers reject both via
			// isPerTargetInteraction)
			event.type === "longPress" ||
			event.type === "hover"
		);
	},

	handle(state, event, registries) {
		// Moves the rubber band of a path being drawn, and nothing else. Taken
		// before the text edit commit below, like zoom and scroll.
		if (event.type === "hover") {
			return handlePathDrawGesture(state, event, registries);
		}

		// Zoom handling
		// Handled before the text edit commit below, so zooming does not interrupt an active edit.
		if (event.type === "zoom" && event.zoomScale != null) {
			const zoomRange = readZoomRange(state);
			const newZoom = clampZoom(
				state.viewport.zoom * event.zoomScale,
				zoomRange,
			);
			const { minX, minY, width, height, zoom } = state.viewport;
			const currentViewBoxWidth = width / zoom;
			const currentViewBoxHeight = height / zoom;
			const newViewBoxWidth = width / newZoom;
			const newViewBoxHeight = height / newZoom;
			const offsetX = (event.last.x - minX) / currentViewBoxWidth;
			const offsetY = (event.last.y - minY) / currentViewBoxHeight;
			const newMinX = event.last.x - newViewBoxWidth * offsetX;
			const newMinY = event.last.y - newViewBoxHeight * offsetY;

			return {
				...state,
				// The rubber band's end would no longer sit under the pointer; the
				// next pointer move brings it back.
				pathPreview: null,
				viewport: {
					...state.viewport,
					zoom: roundZoom(newZoom, zoomRange),
					minX: roundToDecimal(newMinX, PRECISION.COORDINATE),
					minY: roundToDecimal(newMinY, PRECISION.COORDINATE),
				},
			};
		}

		// Scroll handling (wheel scroll + edge scroll + the fling after a released pan)
		// As with zoom, update only the viewport without interrupting text editing.
		if (event.type === "scroll" && event.scrollDelta) {
			const { deltaX, deltaY } = event.scrollDelta;
			const svgDeltaX = deltaX / state.viewport.zoom;
			const svgDeltaY = deltaY / state.viewport.zoom;

			return {
				...state,
				// As for zoom.
				pathPreview: null,
				viewport: {
					...state.viewport,
					minX: roundToDecimal(
						state.viewport.minX + svgDeltaX,
						PRECISION.COORDINATE,
					),
					minY: roundToDecimal(
						state.viewport.minY + svgDeltaY,
						PRECISION.COORDINATE,
					),
				},
			};
		}

		// Preview takes every other event: only a pan or a zoom happens there. A
		// Space pan's events are taken the same way, an armed drawing tool
		// included.
		if (isPreviewing(state) || isPanKeyPan(state, event)) {
			return handlePanOnlyGesture(state, event);
		}

		// Commit text editing if active (into the drag's snapshot on a dragStart,
		// though a mouse press has committed already, so that is a no-op in
		// practice). On touch this waits for the tap to resolve (the click branch
		// below): a background touch may become a pan or a pinch, and viewport
		// navigation must not destroy an active edit the way it doesn't for wheel
		// scroll.
		const isTouch = event.pointerType === "touch";
		let nextState = isTouch
			? state
			: commitTextEditIntoDragSnapshot(state, registries);

		// Touch long press: open the context menu, mirroring the right-button click.
		// The recognizer ends the gesture (the lift fires no click), so the touch
		// tap-deferral does not apply — commit any active edit now, like the mouse
		// path does.
		if (event.type === "longPress") {
			return {
				// Selecting first: the menu has to act on what was pressed
				// (see selectContextMenuTarget).
				...selectContextMenuTarget(
					commitTextEditIfNeeded(nextState, registries),
					event,
					registries,
				),
				contextMenuPosition: {
					clientX: event.clientLast.x,
					clientY: event.clientLast.y,
				},
				// A new context menu supersedes any open ObjectMenu / category flyout.
				objectMenuOpenId: null,
				...closeStencilPopups(),
			};
		}

		// Middle-/right-button drag for viewport panning (GrabScroll).
		// Middle button (1) pans only; right button (2) also opens the context
		// menu on click. (#159) Releasing either mid-motion leaves a fling behind,
		// which arrives here as inertialScroll-derived scroll events.
		if (event.button === 1 || event.button === 2) {
			if (event.button === 2 && event.type === "click") {
				nextState = {
					// Selecting first: the menu has to act on what was clicked
					// (see selectContextMenuTarget).
					...selectContextMenuTarget(nextState, event, registries),
					contextMenuPosition: {
						clientX: event.clientLast.x,
						clientY: event.clientLast.y,
					},
					// A new context menu supersedes any open ObjectMenu / category flyout.
					objectMenuOpenId: null,
					...closeStencilPopups(),
				};
			}

			if (event.type === "dragStart") {
				nextState = claimDrag(
					nextState,
					{ kind: "pan" },
					{ edgeScroll: false },
				);
			}
			if (event.type === "drag") {
				nextState = {
					...nextState,
					// As for zoom.
					pathPreview: null,
					viewport: calcPannedViewport(
						state.drag?.startSnapshot.viewport ?? state.viewport,
						event.clientDelta,
					),
				};
			}
			return nextState;
		}

		// Left button in draw mode: only shapes that support bounds drawing.
		// No text edit to commit: an armed tool and a session are one `mode`.
		const drawingPreset =
			nextState.mode.kind === "draw" ? nextState.mode.preset : null;
		const drawingObjectType =
			drawingPreset !== null &&
			registries.objectFactory.supportsBoundsDrawing(drawingPreset.objectType)
				? drawingPreset.objectType
				: null;
		if (
			event.button === 0 &&
			drawingPreset !== null &&
			drawingObjectType !== null
		) {
			// Starting to draw dismisses an open context menu / ObjectMenu /
			// category flyout / Other shapes popover, as a press elsewhere does.
			if (
				nextState.contextMenuPosition !== null ||
				nextState.objectMenuOpenId !== null ||
				isAnyStencilPopupOpen(nextState)
			) {
				nextState = {
					...nextState,
					contextMenuPosition: null,
					objectMenuOpenId: null,
					...closeStencilPopups(),
				};
			}

			// An open path takes every left-button event, and a click opens one
			// (or, for a type not drawn vertex by vertex, disarms the tool).
			if (isDrawingPath(nextState) || event.type === "click") {
				return handlePathDrawGesture(nextState, event, registries);
			}

			if (event.type === "dragStart") {
				// `mode` stays armed through the draw; dragEnd disarms it.
				return claimDrag(
					nextState,
					{
						kind: "draw",
						rect: {
							startX: event.start.x,
							startY: event.start.y,
							endX: event.start.x,
							endY: event.start.y,
						},
					},
					{ edgeScroll: true },
				);
			}

			const drawDrag = nextState.drag?.kind === "draw" ? nextState.drag : null;

			if (event.type === "drag") {
				if (drawDrag === null) {
					return nextState;
				}
				const currentPreview = drawDrag.rect;

				// Shift constrains a polyline to horizontal / vertical.
				const resolved = lockAndSnapDrawPoint(
					{ x: currentPreview.startX, y: currentPreview.startY },
					event,
					{
						lockAxis: event.mods.shift && drawingObjectType === "polyline",
						zoom: nextState.viewport.zoom,
						snapCandidates: drawDrag.startSnapshot.snapCandidates,
					},
				);

				return writeDragFeedback(
					{
						...nextState,
						drag: {
							...drawDrag,
							rect: {
								...currentPreview,
								endX: resolved.point.x,
								endY: resolved.point.y,
							},
						},
					},
					{
						snapFeedback: resolved.snapFeedback,
						axisLockFeedback: resolved.axisLockFeedback,
					},
				);
			}

			if (event.type === "dragEnd" && drawDrag !== null) {
				// endX/endY are already snapped during the drag event, so use the rect as-is.
				const { startX, startY, endX, endY } = drawDrag.rect;
				const doc = registries.objectFactory.createDocFromBounds(
					drawingObjectType,
					startX,
					startY,
					endX,
					endY,
					drawingPreset.defaultOverrides,
				);

				// No doc below the minimum size: nothing is placed, so nothing is committed.
				if (doc) {
					const objectState = registries.objectMapper.toState(doc);
					nextState = commitEdit({
						...nextState,
						objects: { ...nextState.objects, [objectState.id]: objectState },
						rootIds: [...nextState.rootIds, objectState.id],
						selection: { objectIds: [objectState.id], part: null },
					});
				}

				return { ...nextState, mode: NORMAL_MODE, pathPreview: null };
			}

			return nextState;
		}

		// Touch: a one-finger drag on the canvas background pans instead of
		// area-selecting (area selection is unavailable on touch for now; a
		// multi-select alternative is a separate task). Scoped to drag events so a
		// background tap still deselects via the click branch below.
		if (
			isTouch &&
			event.button === 0 &&
			(event.type === "dragStart" ||
				event.type === "drag" ||
				event.type === "dragEnd")
		) {
			// Cooperative: the background belongs to the host page. The browser may
			// resolve this very drag into a page scroll (touch-action allows it) and
			// cancel the pointer, so panning here would fight the page and jitter.
			// Moving the view is still possible with two fingers, which convert this
			// drag into a pinch. Shape drags are untouched — their hit elements carry
			// touch-action: none (see CanvasStyled), so those never race the page.
			if (event.gestureHandling === "cooperative") {
				return nextState;
			}
			if (event.type === "dragStart") {
				nextState = claimDrag(
					nextState,
					{ kind: "pan" },
					{ edgeScroll: false },
				);
			}
			// dragStart pans too: it already carries a threshold-sized clientDelta,
			// and a slow touch stream may deliver only dragStart in a frame.
			if (event.type === "dragStart" || event.type === "drag") {
				nextState = {
					...nextState,
					viewport: calcPannedViewport(
						state.drag?.startSnapshot.viewport ?? state.viewport,
						event.clientDelta,
					),
				};
			}
			return nextState;
		}

		// Left-button drag for area selection
		if (event.button === 0) {
			if (event.type === "dragStart") {
				// An additive marquee keeps what was selected and adds to it; a plain one
				// replaces the selection.
				const isAdditive = isAdditiveSelectionMod(event.mods);
				// A marquee only ever picks up shapes, so an additive one started while
				// a connector was selected builds on nothing.
				const baseIds =
					isAdditive && getSelectedConnectorId(nextState) === null
						? nextState.selection.objectIds
						: [];
				return claimDrag(
					{
						...nextState,
						selection: { objectIds: baseIds, part: null },
						// A plain marquee clears it here too (not only on "pressed"): the
						// early-out below keeps the previous multiSelectGroup as-is while the
						// hit set stays empty. An additive one keeps the base's group until the
						// first hit rebuilds it.
						multiSelectGroup: isAdditive ? nextState.multiSelectGroup : null,
						objectMenuOpenId: null,
						...closeStencilPopups(),
					},
					{
						kind: "marquee",
						rect: {
							startX: event.start.x,
							startY: event.start.y,
							endX: event.last.x,
							endY: event.last.y,
						},
						hitIds: [],
						baseIds,
					},
					{ edgeScroll: true },
				);
			}

			if (event.type === "drag" && nextState.drag?.kind === "marquee") {
				const area = nextState.drag;
				const { startX, startY } = area.rect;
				const endX = event.last.x;
				const endY = event.last.y;
				const areaMinX = Math.min(startX, endX);
				const areaMinY = Math.min(startY, endY);
				const areaMaxX = Math.max(startX, endX);
				const areaMaxY = Math.max(startY, endY);

				// bboxes were built once at dragStart; objects do not move during a marquee,
				// so containment is a pure O(N) scan with no per-frame bbox recomputation (#124).
				const { bboxes, bboxEntries } = area.startSnapshot;
				const hitIds = collectIdsInArea(
					bboxEntries,
					areaMinX,
					areaMinY,
					areaMaxX,
					areaMaxY,
				);

				// Same hit set as the previous frame: keep the selection / multiSelectGroup
				// as-is and skip group folding and multiSelectGroup rebuilding (#219).
				// Element order is stable because collectIdsInArea scans the same bboxEntries.
				const areSameIds =
					hitIds.length === area.hitIds.length &&
					hitIds.every((id, i) => id === area.hitIds[i]);
				if (areSameIds) {
					return {
						...nextState,
						drag: { ...area, rect: { ...area.rect, endX, endY } },
					};
				}

				// Base first, then whatever the marquee newly encloses. baseIds is empty for
				// a plain marquee, which leaves this as the hit set itself.
				const baseIdSet = new Set(area.baseIds);
				const unionIds = [
					...area.baseIds,
					...hitIds.filter((hitId) => !baseIdSet.has(hitId)),
				];
				const selectedIds = autoSelectParentGroups(nextState, unionIds);

				let multiSelectGroup = null;
				if (selectedIds.length > 1) {
					multiSelectGroup = createMultiSelectGroup(
						selectedIds,
						nextState.objects,
						registries,
						state.multiSelectGroup,
						bboxes,
					);
				}

				nextState = {
					...nextState,
					drag: { ...area, rect: { ...area.rect, endX, endY }, hitIds },
					selection: { objectIds: selectedIds, part: null },
					multiSelectGroup,
				};
				return nextState;
			}

			// The marquee's selection is already in place, and its rectangle goes
			// with the drag (handleGesture's close-out).
			if (event.type === "dragEnd" && nextState.drag?.kind === "marquee") {
				return nextState;
			}
		}

		// Double-click on empty canvas outside the frame of the canvas object being
		// edited: leaves it.
		if (
			event.type === "doubleClick" &&
			nextState.enteredCanvas !== null &&
			!isPointInBoundingBox(
				event.last,
				calcEnteredCanvasRegion(nextState.enteredCanvas),
			)
		) {
			return requestLeaveCanvas(nextState, registries);
		}

		// Clear selection and close menus on a left press — on touch, only once the
		// tap resolves (click). A pan or pinch must not clear the selection, the open
		// menus, or an active edit; pinch suppresses click, so two-finger gestures
		// preserve them automatically.
		if (event.button === 0 && event.type === (isTouch ? "click" : "pressed")) {
			if (isTouch) {
				// The deferred commit from the top of handle()
				nextState = commitTextEditIfNeeded(nextState, registries);
			}
			nextState = {
				...nextState,
				// Close the context menu if it is open
				contextMenuPosition: null,
				// Reset the ObjectMenu expansion
				objectMenuOpenId: null,
				...closeStencilPopups(),
			};
			// An additive modifier means this press opens an additive marquee, so the
			// selection it builds on has to survive the press. Touch carries no
			// modifiers, so its tap always clears.
			if (isTouch || !isAdditiveSelectionMod(event.mods)) {
				nextState = {
					...nextState,
					selection: EMPTY_SELECTION,
					// Reset the multi-select group
					multiSelectGroup: null,
				};
			}
		}

		return nextState;
	},
};
