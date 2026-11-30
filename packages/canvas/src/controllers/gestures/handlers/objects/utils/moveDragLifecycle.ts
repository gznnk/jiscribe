import type { CanvasControllerState } from "../../../../CanvasTypes";
import { claimDrag } from "../../../../utils/claimDrag";
import { closeStencilPopups } from "../../../../utils/closeStencilPopups";
import { commitEditIfChanged } from "../../../../utils/commitEdit";
import { updateAffectedGroupBounds } from "../../../../utils/updateAffectedGroupBounds";

/**
 * Opens a move drag at its dragStart, the selection already settled
 * (settleDragStartSelection): names the drag `"move"`, lets it scroll at the
 * canvas edge, and closes the object menu's dropdown and the stencil popups.
 *
 * @param state - The state at the dragStart; returned with only the menus closed when no drag is open
 */
export const openMoveDrag = (
	state: CanvasControllerState,
): CanvasControllerState =>
	claimDrag(
		{
			...state,
			// Close the object menu dropdown at drag start
			objectMenuOpenId: null,
			...closeStencilPopups(),
		},
		{ kind: "move" },
		{ edgeScroll: true },
	);

/**
 * Closes a move drag on its dragEnd: commits the edit when the last frame changed
 * the document, then refits the groups above what moved.
 *
 * @param stateBeforeFrame - The state the dragEnd reached the handler with, which the edit is compared against
 * @param draggedState - The state after the last frame, with whatever the handler wrote on the release
 */
export const finishMoveDrag = (
	stateBeforeFrame: CanvasControllerState,
	draggedState: CanvasControllerState,
): CanvasControllerState => {
	const committedState = commitEditIfChanged(stateBeforeFrame, draggedState);
	return updateAffectedGroupBounds(
		committedState,
		committedState.selection.objectIds,
	);
};
