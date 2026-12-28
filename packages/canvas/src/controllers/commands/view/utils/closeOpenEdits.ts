import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { commitTextEditIfNeeded } from "../../../textEdit/commitTextEditIfNeeded";
import { NORMAL_MODE } from "../../../utils/uiState/normalMode";

/**
 * Closes everything in flight that a transition away from the document being
 * edited cannot carry along: a drag is cancelled, an open text edit committed,
 * an armed drawing tool disarmed with the path it holds.
 *
 * @param state - The state to close. A drag's objects go back to its start
 *   snapshot, since a move, resize or slider drag writes its frames straight
 *   into the objects and no dragEnd will commit them; a caller that can arrive
 *   mid-drag has the gesture recognizer reset first. A press held short of a
 *   drag is dropped by that reset in the same way, so `isPressHeld` is lowered
 *   here too
 * @param registries - What committing an open text edit reads
 * @returns `commitVersion` advances only when an open text edit changed the
 *   text, so the caller records history as for any other commit
 */
export const closeOpenEdits = (
	state: CanvasControllerState,
	registries: Pick<ICanvasRegistries, "objectPartKind">,
): CanvasControllerState => {
	const restoredState: CanvasControllerState =
		state.drag === null
			? state
			: { ...state, objects: state.drag.startSnapshot.objects };
	return {
		...commitTextEditIfNeeded(restoredState, registries),
		mode: NORMAL_MODE,
		pathPreview: null,
		drag: null,
		isPressHeld: false,
	};
};
