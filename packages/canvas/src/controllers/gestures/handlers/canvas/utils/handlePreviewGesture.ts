import { calcPannedViewport } from "./calcPannedViewport";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { claimDrag } from "../../../utils/claimDrag";

/**
 * CanvasEventHandler's answer to every press in preview, wherever it landed
 * (handleGesture routes them all to the background): a drag with any button
 * pans, and nothing else changes anything — no selection, context menu, text
 * edit or drawing. Zoom and scroll are taken before this is reached.
 *
 * @param state - The state in preview
 * @param event - The event, already routed to the canvas. A one-finger touch
 *   drag under `gestureHandling: "cooperative"` is left to the host page, as
 *   outside preview
 * @returns The state with the view panned from the drag's start, or as given
 *   for every event that is not a drag, and for the frames of a drag opened
 *   before preview was entered
 */
export const handlePreviewGesture = (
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
	// Only a drag this claimed: one opened before preview has no pan's snapshot.
	if (pannedState.drag?.kind !== "pan") {
		return state;
	}
	// dragStart pans too: it already carries a threshold-sized clientDelta.
	return {
		...pannedState,
		viewport: calcPannedViewport(
			pannedState.drag.startSnapshot.viewport,
			event.clientDelta,
		),
	};
};
