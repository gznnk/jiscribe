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
 * converted to scroll/zoom), and "inertialScrollEnd", which handleGesture consumes
 * as a state transition without routing it anywhere.
 * Adds canvas-specific events like dragOver, dragLeave, scroll, and zoom.
 */
export type EventType =
	| Exclude<
			GestureType,
			"wheel" | "pinch" | "inertialScroll" | "inertialScrollEnd"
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
	 * Determines if this handler supports the given canvas event. Runs on every
	 * frame of a drag, so it only reads the state, never writes it, and never walks
	 * the whole document or the selection; what a drag needs to know about them is
	 * settled once in {@link GestureHandler.beforeDragStart}.
	 * @param event - The canvas event to check
	 * @param state - The state the router is about to hand to `handle`, after any
	 *   step the router runs ahead of routing; a handler that decides from the
	 *   event alone leaves it out of its own signature
	 * @returns true if this handler can process the event
	 */
	supports(event: CanvasEvent, state: CanvasControllerState): boolean;

	/**
	 * Settles, at a dragStart and ahead of routing, what this handler needs for the
	 * whole drag (anything that depends on the whole document or the selection),
	 * writing it into the start snapshot's `extras` (withDragStartExtra). Pure,
	 * like `handle`. Called on every handler that has it, whichever takes the drag.
	 *
	 * Only a router that calls it on its sub-handlers calls it (ObjectEventHandler
	 * today); implemented under any other router, it is never called.
	 * @param state - The state at the dragStart, the selection already settled
	 * @param event - The dragStart event
	 * @param registries - The per-canvas registry contract
	 * @returns The state with what this handler settled in the start snapshot
	 */
	beforeDragStart?(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState;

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
