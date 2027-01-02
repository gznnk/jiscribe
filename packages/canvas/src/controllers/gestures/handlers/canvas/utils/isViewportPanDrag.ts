import type { CanvasControllerState } from "../../../../CanvasTypes";
import {
	isPreviewPanTarget,
	isPreviewing,
} from "../../../../utils/uiState/previewState";

/**
 * Whether a confirmed drag with this target is a viewport pan (the touch
 * one-finger background drag routed by CanvasEventHandler, or in preview any
 * drag not on a menu, which handleGesture routes to the background). Injected
 * into the GestureRecognizer as its shouldPinchFromDrag policy, wrapped in a
 * closure that supplies canvasState: a second touch may close such a drag and
 * convert it into a pinch, while object drags and shape drawing must not be
 * interrupted (#25). Living beside the routing keeps the "what is a pan"
 * knowledge out of the recognizer.
 *
 * @param targetKind - The drag's data-kind target fixed at pointerdown;
 *   undefined for targets with no [data-kind] ancestor, which is a pan only in
 *   preview.
 * @param canvasState - Current controller state; only `previewOwner` and
 *   `mode` are consulted (an armed drawing tool claims canvas-target drags for
 *   itself, and preview never has one armed).
 */
export const isViewportPanDrag = (
	targetKind: string | undefined,
	canvasState: CanvasControllerState,
): boolean =>
	isPreviewing(canvasState)
		? isPreviewPanTarget(canvasState, targetKind)
		: targetKind === "canvas" && canvasState.mode.kind !== "draw";
