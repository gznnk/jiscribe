import { createDocSnapshotFromState } from "./createDocSnapshotFromState";
import { dropDocCache } from "./readCachedSnapshotDoc";
import type { CanvasControllerState } from "../CanvasTypes";

/**
 * Time window (milliseconds) for coalescing consecutive operations into a single undo entry.
 * As long as operations with the same coalesceKey continue within this interval, only present is
 * updated without growing past.
 */
const HISTORY_COALESCE_WINDOW_MS = 1000;

/** How many entries `past` holds; the oldest go first. */
export const MAX_PAST_ENTRIES = 50;

/**
 * Records history if commitVersion has changed, and also raises a save request.
 * Only a reducer may call this, once per action, after everything else the action does.
 *
 * On commit, if an event handler has set a coalesce key in state.historyCoalesce.pending, then as
 * long as the previous commit (recorded) has the same key and is within the time window, present is
 * swapped without growing past, coalescing consecutive operations into a single entry (e.g. repeated
 * arrow-key nudges). pending is consumed by the history layer here and always reset to null.
 */
export const recordHistoryIfNeeded = (
	state: CanvasControllerState,
	previousState: CanvasControllerState,
): CanvasControllerState => {
	if (!(
		state.commitVersion > 0 &&
		state.commitVersion !== previousState.commitVersion
	)) {
		return state;
	}

	const now = Date.now();

	// Match the coalesce key set by the handler (intent) against the previous commit's coalesce id (recorded)
	const pending = state.historyCoalesce.pending;
	const previousRecorded = previousState.historyCoalesce.recorded;
	const canMerge =
		pending !== null &&
		previousRecorded !== null &&
		previousRecorded.key === pending &&
		now - previousRecorded.time <= HISTORY_COALESCE_WINDOW_MS;

	const past = canMerge
		? state.history.past
		: [...state.history.past, dropDocCache(state.history.present)].slice(
				-MAX_PAST_ENTRIES,
			);

	return {
		...state,
		saveRequest: {
			version: state.saveRequest.version + 1,
			nonce: crypto.randomUUID(),
		},
		// Consume pending and update recorded (a non-coalescing commit becomes null = coalesce boundary). pending is always reset to null.
		historyCoalesce: {
			recorded: pending === null ? null : { key: pending, time: now },
			pending: null,
		},
		history: {
			past,
			// Lazy snapshot: the Doc tree is not rebuilt here. During a coalesce
			// merge past is untouched too, so a key-repeat commit does zero
			// O(N) conversion work.
			present: createDocSnapshotFromState(state),
			future: [],
		},
	};
};
