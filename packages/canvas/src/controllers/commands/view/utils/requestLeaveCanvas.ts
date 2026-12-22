import { closeOpenEdits } from "./closeOpenEdits";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";

/**
 * Asks to be put outside the canvas being edited (`pendingScopeChange`), after
 * closing what is in flight inside it (closeOpenEdits). The reducer settles and
 * records the commit of an open text edit as any other, then carries the
 * request out.
 *
 * @param state - The state to leave from; a drag under way is cancelled, so a
 *   caller that can arrive mid-drag has the gesture recognizer reset first
 * @param registries - What committing an open text edit reads
 * @returns `state` itself when nobody is inside a canvas
 */
export const requestLeaveCanvas = (
	state: CanvasControllerState,
	registries: Pick<ICanvasRegistries, "objectPartKind">,
): CanvasControllerState =>
	state.enteredCanvas === null
		? state
		: {
				...closeOpenEdits(state, registries),
				pendingScopeChange: { kind: "leave" },
			};
