import { SETTLE_KINDS } from "./settleKinds";
import type { SettleKind } from "./settleKinds";
import type { SettleContext } from "./SettleStepTypes";
import type { CanvasControllerState } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import { materializeObjects } from "../utils/cowObjects";

/** What a transition tells the settling besides the two states. */
export type SettleTransitionOptions = {
	/** See {@link SettleContext.forceRemeasure}. Defaults to false. */
	forceRemeasure?: boolean;
};

/**
 * The kind before which a copy-on-write objects view is flattened: after the
 * re-measure, the frames and the placement, which narrow their scans to the
 * view's written ids (collectCowChangedKeys), and before the vertices, which
 * rewrite through a spread.
 */
const FLATTEN_BEFORE_KIND: SettleKind = "dependents";

/**
 * Settles what a reducer transition moved: runs the registered steps kind by
 * kind (`SETTLE_KINDS`), every step of a kind before the next kind, core's and
 * the object types' alike (`ICanvasRegistries.settleStep`). The canvas reducer
 * calls it once per transition; history, the move preview and the camera are
 * the reducer's, after it.
 *
 * A copy-on-write objects view is flattened ahead of the `FLATTEN_BEFORE_KIND`
 * steps (see materializeStateObjects) while no drag is open, and on a
 * transition that raised `commitVersion`, whose result history records. On any
 * other frame of a drag it stays a view, which the next frame builds on; the
 * transition that closes the drag flattens it here.
 *
 * @param state - The transition's result
 * @param previousState - The state to compare against, handed to every step as
 *   `context.previousState`: the state the transition started from, unless the
 *   transition says otherwise
 * @param registries - The canvas's registries; `settleStep` names the steps
 * @param options - See {@link SettleTransitionOptions}
 * @returns `state` itself when no step changed anything
 */
export const settleTransition = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
	registries: ICanvasRegistries,
	{ forceRemeasure = false }: SettleTransitionOptions = {},
): CanvasControllerState => {
	const context: SettleContext = {
		previousState,
		transitionResult: state,
		registries,
		forceRemeasure,
	};
	let settledState = state;
	for (const kind of SETTLE_KINDS) {
		if (
			kind === FLATTEN_BEFORE_KIND &&
			(settledState.drag === null ||
				settledState.commitVersion !== previousState.commitVersion)
		) {
			settledState = materializeStateObjects(settledState);
		}
		for (const step of registries.settleStep.stepsOf(kind)) {
			settledState = step.settle(settledState, context);
		}
	}
	return settledState;
};

/**
 * Flattens a state's copy-on-write objects view, so history, persistence and
 * the next gesture's snapshot only ever hold plain records (#213). A state
 * already holding a plain Record comes back as the same reference.
 *
 * @param state - Any controller state
 */
const materializeStateObjects = (
	state: CanvasControllerState,
): CanvasControllerState => {
	const objects = materializeObjects(state.objects);
	return objects === state.objects ? state : { ...state, objects };
};
