import { FlowDropDragHandler } from "./FlowDropDragHandler";
import { ObjectClickHandler } from "./ObjectClickHandler";
import { ObjectMoveDragHandler } from "./ObjectMoveDragHandler";
import { isMoveDragEvent } from "./utils/isMoveDragEvent";
import { settleDragStartSelection } from "./utils/settleDragStartSelection";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";
import { commitTextEditUnlessTouchPress } from "../utils/commitTextEditUnlessTouchPress";
import { isPerTargetInteraction } from "../utils/isPerTargetInteraction";

/**
 * Sub-handlers of the "object" targetKind, exported for the exclusivity test.
 * Move drag events none of them takes go to ObjectMoveDragHandler, which is not
 * one of them.
 */
export const OBJECT_HANDLERS: readonly GestureHandler[] = [
	ObjectClickHandler,
	FlowDropDragHandler,
];

/**
 * Main handler for all object-level events (not on canvas).
 * Routes each event to the first sub-handler whose supports() accepts it: presses,
 * clicks and double clicks to ObjectClickHandler, the frames of a move drag that
 * concern a flow to FlowDropDragHandler. Their supports() are mutually exclusive,
 * so the array order never decides routing. Any other move drag event goes to
 * ObjectMoveDragHandler; whatever else reaches here passes through.
 *
 * Shape-agnostic, since each shape's handling is resolved dynamically via the registry.
 *
 * Note: the drag's start snapshot is frozen by handleGesture(); this handler only
 * patches it at dragStart, ahead of routing: the committed text edit, the
 * finalized selection (settleDragStartSelection) and what each sub-handler settles
 * in its beforeDragStart.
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

		if (isMoveDragEvent(event)) {
			const objectStartState =
				nextState.drag?.startSnapshot.objects[targetObjectId];
			if (!objectStartState) {
				return nextState;
			}
			if (event.type === "dragStart") {
				nextState = settleDragStartSelection(
					nextState,
					objectStartState,
					event,
					registries,
				);
				for (const handler of OBJECT_HANDLERS) {
					if (handler.beforeDragStart !== undefined) {
						nextState = handler.beforeDragStart(nextState, event, registries);
					}
				}
			}
		}

		for (const handler of OBJECT_HANDLERS) {
			if (handler.supports(event, nextState)) {
				return handler.handle(nextState, event, registries);
			}
		}
		return isMoveDragEvent(event)
			? ObjectMoveDragHandler.handle(nextState, event, registries)
			: nextState;
	},
};
