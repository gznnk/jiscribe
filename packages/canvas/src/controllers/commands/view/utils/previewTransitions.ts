import { closeOpenEdits } from "./closeOpenEdits";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { clearAllSelection } from "../../../selection/writers/clearAllSelection";

/**
 * Puts the canvas into preview, closing everything preview has no way to show
 * or leave: an open text edit is committed, an armed drawing tool disarmed, the
 * selection dropped and every menu and picker closed. From inside a canvas it
 * asks to be put outside as well, so preview always shows the whole file. The
 * chrome's form and panels and `activeModal` are left as they are.
 *
 * @param state - The state to enter from. A drag under way is cancelled
 *   (closeOpenEdits): only the host's `viewOnly` can arrive mid-drag (the toggle
 *   waits for the drag to end), and Canvas resets the recognizer before it
 *   dispatches SET_HOST_VIEW_ONLY. The multi-select group is not restored, as
 *   the selection it wraps is dropped
 * @param registries - What committing an open text edit reads
 * @param owner - Who entered; the toggle's preview offers an exit, the host's
 *   does not. Entering again overwrites the owner
 * @returns The state in preview. `commitVersion` advances only when an open
 *   text edit changed the text, so the caller records history as for any
 *   other commit
 */
export const enterPreview = (
	state: CanvasControllerState,
	registries: Pick<ICanvasRegistries, "objectPartKind">,
	owner: "host" | "toggle",
): CanvasControllerState => ({
	...clearAllSelection(closeOpenEdits(state, registries)),
	selectionPolyRotation: null,
	contextMenuPosition: null,
	previewOwner: owner,
	pendingScopeChange: state.enteredCanvas === null ? null : { kind: "leave" },
});

/**
 * Takes the canvas out of preview, back to editing with nothing selected. The
 * chrome comes back in the form it was entered from, since entering never
 * touched it.
 *
 * @param state - The state in preview. A pan under way is dropped with it: no
 *   dragEnd will close it (Canvas resets the recognizer before the host's
 *   SET_HOST_VIEW_ONLY, the one way out a drag cannot block), and an open
 *   drag would go on refusing every command but the view ones. A held press
 *   (`isPressHeld`) is dropped on the same terms
 */
export const leavePreview = (
	state: CanvasControllerState,
): CanvasControllerState => ({
	...state,
	previewOwner: null,
	drag: null,
	isPressHeld: false,
});
