import { calcPannedViewport } from "./calcPannedViewport";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { claimDrag } from "../../../utils/claimDrag";

/**
 * CanvasEventHandler's answer to every press that can do nothing but pan:
 * every press in preview, and a Space pan's (isPanKeyPan). handleGesture routes
 * both to the background wherever they landed. A drag pans, and nothing else
 * changes anything — no selection, context menu, text edit or drawing; an open
 * path keeps its vertices, its rubber band hidden until the pointer moves again,
 * as under a middle-button pan. Zoom and scroll are taken before this is
 * reached.
 *
 * @param state - The state in preview, or with a Space pan under way
 * @param event - The event, already routed to the canvas. A one-finger touch
 *   drag under `gestureHandling: "cooperative"` is left to the host page, as
 *   outside preview
 * @returns The state with the view panned from the drag's start, or as given
 *   for every event that is not a drag, and for the frames of a drag this did
 *   not open as a pan (one opened before preview was entered)
 */
export const handlePanOnlyGesture = (
	state: CanvasControllerState,
	event: CanvasEvent,
): CanvasControllerState => {
	if (event.type !== "dragStart" && event.type !== "drag") {
		return state;
	}
	if (
		event.pointerType === "touch" &&
		event.button === 0 &&
		event.gestureHandling === "cooperative"
	) {
		return state;
	}
	const pannedState =
		event.type === "dragStart"
			? claimDrag(state, { kind: "pan" }, { edgeScroll: false })
			: state;
	// Only a drag claimed as a pan: one opened before preview has no pan's snapshot.
	if (pannedState.drag?.kind !== "pan") {
		return state;
	}
	// dragStart pans too: it already carries a threshold-sized clientDelta.
	return {
		...pannedState,
		pathPreview: null,
		viewport: calcPannedViewport(
			pannedState.drag.startSnapshot.viewport,
			event.clientDelta,
		),
	};
};
