import type { CanvasControllerState } from "../../CanvasTypes";

/**
 * Whether the transition from `previousState` to `state` is the release of an
 * Alt drag that took its copies back (discardUnmovedAltDragCopies): the document
 * is the record from before the copy again, and nothing was committed.
 *
 * @param state - The transition's result; only `objects` is read
 * @param previousState - The state the transition started from; only `drag` is
 *   read
 */
export const isAltDragCopiesDiscarded = (
	state: Pick<CanvasControllerState, "objects">,
	previousState: Pick<CanvasControllerState, "drag">,
): boolean => {
	const { drag } = previousState;
	return (
		drag?.kind === "move" &&
		drag.stateBeforeCopies !== undefined &&
		state.objects === drag.stateBeforeCopies.objects
	);
};
