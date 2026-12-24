import type { Prettify } from "@jiscribe/utility-types";

import type { CanvasGestureHandling } from "../../CanvasGestureHandling";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import type {
	Gesture,
	GestureType,
} from "../recognizer/GestureRecognizerTypes";

/**
 * Canvas event type.
 * Excludes "wheel", "pinch" and "inertialScroll" from GestureType (all three are
 * converted to scroll/zoom), and "inertialScrollEnd" and "pressCancel", which
 * handleGesture consumes as state transitions without routing them anywhere.
 * Adds canvas-specific events like dragOver, dragLeave, scroll, and zoom.
 */
export type EventType =
	| Exclude<
			GestureType,
			"wheel" | "pinch" | "inertialScroll" | "inertialScrollEnd" | "pressCancel"
	  >
	| "dragOver"
	| "dragLeave"
	| "scroll"
	| "zoom";

/**
 * Canvas event type.
 * Represents high-level user intentions (scroll, zoom, drag, click, etc.)
 * derived from low-level input gestures.
 */
export type CanvasEvent = Prettify<
	{
		type: EventType;
		/**
		 * The canvas's `gestureHandling` prop at the time the gesture fired
		 * ({@link CanvasGestureHandling}). Absent means `"greedy"`. Handlers branch
		 * on it where a gesture is shared with the host page — under
		 * `"cooperative"` a one-finger touch drag on the background belongs to the
		 * page's scroll, not the viewport.
		 */
		gestureHandling?: CanvasGestureHandling;
	} & Omit<Gesture, "type">
>;

/**
 * Interface for gesture handlers.
 * Handlers can determine if they support a canvas event and process it accordingly.
 */
export interface GestureHandler {
	/**
	 * Determines if this handler supports the given canvas event.
	 * @param event - The canvas event to check
	 * @returns true if this handler can process the event
	 */
	supports(event: CanvasEvent): boolean;

	/**
	 * Handles the canvas event and returns the updated canvas controller state.
	 * @param state - The current canvas controller state
	 * @param event - The canvas event to process
	 * @param registries - The per-canvas registry contract, passed explicitly
	 *   (not read from state). Handlers that don't need it may omit the parameter.
	 * @returns The updated canvas controller state
	 */
	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState;
}
