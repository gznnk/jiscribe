import type { CanvasDoc } from "@jiscribe/doc";
import { readTextMeasurementGeneration } from "@jiscribe/doc";
import { type Dispatch, useEffect, useRef } from "react";

import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import {
	canvasToState,
	canvasToStateReusing,
} from "../../states/canvas/CanvasMapper";
import type { CanvasState } from "../../states/canvas/CanvasState";
import type { CanvasControllerState } from "../CanvasTypes";
import { readCachedSnapshotDoc } from "../history/readCachedSnapshotDoc";
import type { CanvasAction } from "../reducer/CanvasActions";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import type { createSelfSaveNonceTracker } from "./utils/createSelfSaveNonceTracker";

export type UseSyncExternalDocParams = {
	/** The latest CanvasDoc passed from the parent */
	canvasDoc: CanvasDoc;
	/** Nonce of the most recent sync message (used to detect fold-back saves) */
	syncNonce: string | undefined;
	/**
	 * Host token identifying which load `canvasDoc` came from; a changed value
	 * means another document was put on the canvas (see the `docLoadId` prop).
	 * Undefined throughout means the host never opts in, leaving every incoming
	 * doc an external edit to the same document.
	 */
	docLoadId: string | undefined;
	/** Canvas's current state (compared with, and reused from, on each incoming doc) */
	canvasState: CanvasControllerState;
	/** Canvas reducer dispatch */
	dispatch: Dispatch<CanvasAction>;
	/**
	 * Discards the gestures in progress that the document coming in would pull the
	 * objects out from under. Called right before it is dispatched, with its state;
	 * null for another document (`docLoadId`), which no gesture outlives.
	 */
	resetGestureState: (nextState: CanvasState | null) => void;
	/**
	 * Shared tracker (populated by useNotifySaveRequest on delivery) that tells a
	 * fold-back of our own save apart from a genuine external change.
	 */
	selfSaveNonceTracker: ReturnType<typeof createSelfSaveNonceTracker>;
	/**
	 * Passed in explicitly (not read via context) because Canvas sits above the
	 * provider of the registries context and so cannot consume it via a hook.
	 */
	registries: CanvasRegistries;
};

/**
 * Custom hook that syncs external canvasDoc changes into the Canvas state.
 *
 * The very first run right after mount is skipped because the reducer already
 * initialized from the same canvasDoc (dispatching SYNC_EXTERNAL would create a
 * redundant history entry).
 *
 * A changed `docLoadId` is a history boundary rather than an edit: it says the
 * host put another document on a canvas that stays mounted, and the previous
 * document's undo entries must not survive into it.
 */
export const useSyncExternalDoc = ({
	canvasDoc,
	syncNonce,
	docLoadId,
	canvasState,
	dispatch,
	resetGestureState,
	selfSaveNonceTracker,
	registries,
}: UseSyncExternalDocParams): void => {
	const hasMountedRef = useRef(false);
	// Seeded with the value of the first render, so the doc the reducer already
	// initialized from is never mistaken for a second load.
	const lastDocLoadIdRef = useRef(docLoadId);
	const { objectMapper, objectContentResizer } = registries;

	// Always-fresh mirror of state so the sync effect below does not need to
	// depend on (and re-run for) every state change.
	const stateRef = useLatestRef(canvasState);

	useEffect(() => {
		if (!hasMountedRef.current) {
			hasMountedRef.current = true;
			return;
		}
		// A load the host declared. Checked ahead of everything below because a
		// declared load has to drop the history even when the fold-back or the
		// content comparison would have called the doc unchanged.
		if (lastDocLoadIdRef.current !== docLoadId) {
			lastDocLoadIdRef.current = docLoadId;
			resetGestureState(null);
			dispatch({
				type: "LOAD_DOCUMENT",
				payload: canvasToState(canvasDoc, objectMapper, objectContentResizer),
				doc: canvasDoc,
			});
			return;
		}
		// Our own save echoed back: the canvas already holds the authoritative
		// state, so a fold-back carries no new information — and may even arrive
		// after a newer commit (issue #29), in which case adopting it would revert
		// the canvas. Ignore it entirely (this also skips the gesture/UI reset
		// below). Consuming the nonce here drains the pending set on every fold-back.
		if (selfSaveNonceTracker.consumeIfSelfSave(syncNonce)) {
			return;
		}
		// One pass both compares the doc with the one on screen and builds its
		// state, keeping every object the change leaves alone (canvasToStateReusing).
		const { history, objects } = stateRef.current;
		const { state: newState, isSameAsReference } = canvasToStateReusing(
			canvasDoc,
			objectMapper,
			objectContentResizer,
			{
				referenceDoc: readCachedSnapshotDoc(
					history.present,
					objectMapper,
					"file",
				),
				committedObjects: history.present.source.objects,
				liveObjects: objects,
				remeasure:
					history.present.textMeasurementGeneration !==
					readTextMeasurementGeneration(),
			},
		);
		// Content-identical doc (e.g. the parent re-created the object): skip
		// entirely. Proceeding would interrupt an in-progress gesture, clear all UI
		// state, and push a redundant history entry even though nothing changed.
		if (isSameAsReference) {
			return;
		}
		resetGestureState(newState);
		dispatch({
			type: "SYNC_EXTERNAL",
			payload: newState,
			doc: canvasDoc,
		});
	}, [
		canvasDoc,
		docLoadId,
		dispatch,
		resetGestureState,
		syncNonce,
		selfSaveNonceTracker,
		objectMapper,
		objectContentResizer,
		stateRef,
	]);
};
