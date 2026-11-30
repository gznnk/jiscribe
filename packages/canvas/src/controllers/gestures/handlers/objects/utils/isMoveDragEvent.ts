import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";

/**
 * Whether the event is one of a move drag's own: its start, a frame or its end
 * (dragOver / dragLeave are not).
 *
 * @param event - The event routed to an object
 */
export const isMoveDragEvent = (event: CanvasEvent): boolean =>
	event.type === "dragStart" ||
	event.type === "drag" ||
	event.type === "dragEnd";
