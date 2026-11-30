import { isMoveDragEvent } from "./utils/isMoveDragEvent";
import { moveDraggedSelection } from "./utils/moveDraggedSelection";
import { finishMoveDrag, openMoveDrag } from "./utils/moveDragLifecycle";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";

/**
 * A plain move drag of the selection (see ObjectEventHandler): every frame moves it
 * from the drag's start snapshot under the axis lock and the snap, and the release
 * commits the move. ObjectEventHandler's default for any move drag event none of
 * its routed handlers takes; it is not one of them.
 */
export const ObjectMoveDragHandler: GestureHandler = {
	supports(event: CanvasEvent): boolean {
		return isMoveDragEvent(event);
	},

	handle(state, event, registries) {
		if (event.type === "dragStart") {
			return moveDraggedSelection(openMoveDrag(state), event, registries, {
				isSnapOff: false,
			});
		}
		const draggedState = moveDraggedSelection(state, event, registries, {
			isSnapOff: false,
		});
		return event.type === "dragEnd"
			? finishMoveDrag(state, draggedState)
			: draggedState;
	},
};
