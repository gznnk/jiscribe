import type { ObjectFactoryRegistry } from "@jiscribe/doc/registries/ObjectFactoryRegistry";
import type { BoundingBox } from "@jiscribe/geometry";

import { StencilFlowDropHandler } from "./StencilFlowDropHandler";
import { EMPTY_SELECTION } from "../../../selection/CanvasSelection";
import type { Stencil } from "../../../ui/objects/Stencil";
import { addStencilObject } from "../../../utils/addStencilObject";
import { claimDrag } from "../../../utils/claimDrag";
import { closeStencilPopups } from "../../../utils/closeStencilPopups";
import { commitTextEditIfNeeded } from "../../../utils/commitTextEditIfNeeded";
import { NORMAL_MODE } from "../../../utils/normalMode";
import { writeDragFeedback } from "../../../utils/writeDragFeedback";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";
import { commitTextEditIntoDragSnapshot } from "../utils/commitTextEditIntoDragSnapshot";
import { isPerTargetInteraction } from "../utils/isPerTargetInteraction";
import {
	SNAP_THRESHOLD_PX,
	buildSnapFeedback,
	findSnap,
} from "../utils/snap/findSnap";
import { isSnapSuppressed } from "../utils/snap/isSnapSuppressed";

/**
 * Extracts the preset ID from a targetAction.
 * Format: "item:<presetId>"
 *
 * Splitting is enough because a preset id holds no colon of its own — StencilRegistry
 * refuses one that does, rather than letting it reach here and resolve to nothing.
 */
const parsePresetId = (targetAction: string): string =>
	targetAction.split(":")[1];

/**
 * Returns the half-size of the ghost shape for a preset.
 * Delegates to each shape's ObjectFactory (no per-type branching here).
 */
const calcObjectDimensions = (
	preset: Stencil,
	objectFactory: ObjectFactoryRegistry,
): { halfWidth: number; halfHeight: number } => {
	const factory = objectFactory.get(preset.objectType);
	if (!factory) {
		throw new Error(`Unsupported object type for menu: ${preset.objectType}`);
	}
	return factory.calcDimensions(preset.defaultOverrides);
};

/**
 * Sub-handlers of a drag off a StencilLibrary item. Drag frames none of them takes
 * place the shape freely, as StencilLibraryItemHandler's own drag and dragEnd do.
 */
const STENCIL_DRAG_HANDLERS: readonly GestureHandler[] = [
	StencilFlowDropHandler,
];

/**
 * Gesture handler for StencilLibrary items.
 * Handles dragging from the StencilLibrary (with edge scrolling) and center placement on press.
 * A drag frame one of STENCIL_DRAG_HANDLERS supports (one over a flow) goes to it;
 * the rest place the shape freely, snapping.
 */
export const StencilLibraryItemHandler: GestureHandler = {
	supports(event: CanvasEvent): boolean {
		return (
			event.targetKind === "menu" &&
			event.targetId === "stencil-library" &&
			isPerTargetInteraction(event)
		);
	},

	handle(state, event, registries) {
		let nextState = state;

		// Pressing on a menu item closes the context menu (the press itself does not place or draw)
		if (event.type === "pressed") {
			nextState = { ...nextState, contextMenuPosition: null };
		}

		if (!event.targetAction) {
			return nextState;
		}

		const presetId = parsePresetId(event.targetAction);
		const preset = registries.stencil.get(presetId);
		if (!preset) {
			return nextState;
		}

		if (event.type === "drag" || event.type === "dragEnd") {
			for (const handler of STENCIL_DRAG_HANDLERS) {
				if (handler.supports(event, state)) {
					return handler.handle(state, event, registries);
				}
			}
		}

		switch (event.type) {
			case "click": {
				// Shapes that don't support bounds drawing are placed at the viewport center;
				// shapes that do (rect / ellipse / polyline) toggle drawing mode
				if (
					!registries.objectFactory.supportsBoundsDrawing(preset.objectType)
				) {
					const { minX, minY, width, height, zoom } = state.viewport;
					const centerX = minX + width / zoom / 2;
					const centerY = minY + height / zoom / 2;
					// Placing selects the new shape, and the open session is owned by the
					// selection (see CanvasMode), so the draft has to be written back
					// first or it rides over onto the shape just placed.
					const committed = commitTextEditIfNeeded(state, registries);
					const placed = addStencilObject(
						committed,
						preset,
						{
							x: centerX,
							y: centerY,
						},
						registries,
					);
					// If a non-drawable shape is pressed while in drawing mode, clear drawing mode.
					// Using a shape item also dismisses any open category flyout (see objectMenu).
					return {
						...placed,
						mode: NORMAL_MODE,
						...closeStencilPopups(),
					};
				}

				const isActive =
					state.mode.kind === "draw" && state.mode.preset.id === presetId;

				if (isActive) {
					return {
						...state,
						mode: NORMAL_MODE,
						...closeStencilPopups(),
					};
				}

				// Drawing mode ON: commit any text edit and clear the selection
				const committed = commitTextEditIfNeeded(state, registries);
				return {
					...committed,
					mode: { kind: "draw", preset },
					selection: EMPTY_SELECTION,
					multiSelectGroup: null,
					objectMenuOpenId: null,
					...closeStencilPopups(),
				};
			}

			case "dragStart": {
				// Commit any text edit and clear the selection before starting
				// drag-and-drop, and drawing mode, regardless of shape type
				const committed = commitTextEditIntoDragSnapshot(state, registries);
				let claimed = claimDrag(
					{
						...committed,
						mode: committed.mode.kind === "draw" ? NORMAL_MODE : committed.mode,
						selection: EMPTY_SELECTION,
						multiSelectGroup: null,
						objectMenuOpenId: null,
						...closeStencilPopups(),
					},
					{
						kind: "stencil",
						preset,
						ghostPosition: event.last,
						objectDimensions: calcObjectDimensions(
							preset,
							registries.objectFactory,
						),
					},
					{ edgeScroll: true },
				);
				for (const handler of STENCIL_DRAG_HANDLERS) {
					if (handler.beforeDragStart !== undefined) {
						claimed = handler.beforeDragStart(claimed, event, registries);
					}
				}
				return claimed;
			}

			case "drag": {
				const drag = state.drag;
				if (drag?.kind !== "stencil") {
					return state;
				}
				const snapCandidates = drag.startSnapshot.snapCandidates;

				if (!snapCandidates || isSnapSuppressed(event)) {
					return {
						...state,
						drag: {
							...drag,
							ghostPosition: event.last,
							snapFeedback: null,
							flowDrop: undefined,
						},
					};
				}

				const pos = event.last;
				const { halfWidth, halfHeight } = drag.objectDimensions;
				const rawBBox: BoundingBox = {
					left: pos.x - halfWidth,
					right: pos.x + halfWidth,
					top: pos.y - halfHeight,
					bottom: pos.y + halfHeight,
				};

				const zoom = state.viewport.zoom;
				// Include the center (midpoint) among the drag-side edge values so center↔center / center↔edge can snap
				const rawCenterX = (rawBBox.left + rawBBox.right) / 2;
				const rawCenterY = (rawBBox.top + rawBBox.bottom) / 2;
				const result = findSnap(
					snapCandidates,
					SNAP_THRESHOLD_PX / zoom,
					[rawBBox.left, rawCenterX, rawBBox.right],
					[rawBBox.top, rawCenterY, rawBBox.bottom],
				);

				const actualBBox: BoundingBox = {
					left: rawBBox.left + result.delta.x,
					right: rawBBox.right + result.delta.x,
					top: rawBBox.top + result.delta.y,
					bottom: rawBBox.bottom + result.delta.y,
				};

				return writeDragFeedback(
					{
						...state,
						drag: {
							...drag,
							ghostPosition: {
								x: pos.x + result.delta.x,
								y: pos.y + result.delta.y,
							},
							flowDrop: undefined,
						},
					},
					{
						snapFeedback: buildSnapFeedback(
							actualBBox,
							result.xResult,
							result.yResult,
							snapCandidates,
						),
					},
				);
			}

			case "dragEnd": {
				// Use the last snapped ghostPosition as the placement coordinate
				const drag = state.drag;
				if (drag?.kind !== "stencil") {
					return state;
				}
				return addStencilObject(
					state,
					drag.preset,
					drag.ghostPosition,
					registries,
				);
			}

			default:
				return nextState;
		}
	},
};
