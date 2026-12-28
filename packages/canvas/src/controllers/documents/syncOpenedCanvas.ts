import { type CanvasDoc, readTextMeasurementGeneration } from "@jiscribe/doc";

import type {
	CanvasDocumentsState,
	EmbeddedCanvasStateCache,
	OpenedCanvas,
} from "./CanvasDocumentsTypes";
import { closeOpenedCanvas } from "./closeOpenedCanvas";
import { hasChangeOutsideCanvasPath } from "./hasChangeOutsideCanvasPath";
import { readDocAtPath } from "./readDocAtPath";
import { reopenOuterCanvas } from "./reopenOuterCanvas";
import { selectLeftCanvas } from "./selectLeftCanvas";
import { canvasToStateReusing } from "../../states/canvas/CanvasMapper";
import type {
	CanvasControllerState,
	DocSnapshot,
	HistoryState,
} from "../CanvasTypes";
import { createDocSnapshotFromState } from "../history/createDocSnapshotFromState";
import { readCachedSnapshotDoc } from "../history/readCachedSnapshotDoc";
import {
	canNavigateHistory,
	restoreHistorySnapshot,
} from "../history/restoreHistorySnapshot";
import type { CanvasAction } from "../reducer/CanvasActions";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import { settleTransition } from "../settle/settleTransition";

/**
 * Why the main document changed under the opened one:
 *
 * - `history`: an undo, a redo or a revert of the canvas's own
 * - `document`: the host handed in another version of the file
 * - `hostHistory`: the same, in answer to an undo or a redo handed to the host
 */
export type MainChangeCause = "history" | "document" | "hostHistory";

/** A history holding the one entry: what the opened document has in place of a stack of its own. */
const historyOf = (present: DocSnapshot): HistoryState => ({
	past: [],
	present,
	future: [],
});

/**
 * Brings the opened canvas in line with the main document after that one
 * changed under it: the opened screen takes over what its frame holds now, stays as
 * it is when that is the same, or is left.
 *
 * It is left when the frame is gone. It is also left when a step of the history
 * changed something out of its sight and nothing in it, so that the person sees what
 * the step did; not in the middle of a drag or a text edit, which only a host's
 * answer can arrive in. Leaving goes one canvas out at a time, up to the main
 * document: each is brought in line in turn, as it was before the change, and the
 * first to stay is the one the change is in.
 *
 * @param documents - With `main` already changed, and a canvas opened
 * @param opened - The canvas opened in `documents`
 * @param previousMain - `main` before the change
 * @param cause - See {@link MainChangeCause}; it also decides what the opened
 *   screen keeps: a step of the canvas's own history leaves the selection and
 *   reveals what changed, a document from the host resets both, as on the main document's screen
 * @param embeddedRegistries - The registries the opened document is edited with
 * @param reduceOpened - The reducer of the opened document
 * @param embeddedCanvasStateCache - Read for the documents around the opened one; takes in
 *   the state the opened screen holds of its own, for its frame to draw the same objects
 */
export const syncOpenedCanvas = (
	documents: CanvasDocumentsState,
	opened: OpenedCanvas,
	previousMain: CanvasControllerState,
	cause: MainChangeCause,
	embeddedRegistries: CanvasRegistries,
	reduceOpened: (
		state: CanvasControllerState,
		action: CanvasAction,
	) => CanvasControllerState,
	embeddedCanvasStateCache: EmbeddedCanvasStateCache,
): CanvasDocumentsState => {
	const { main } = documents;
	const canvasIds = opened.path.map(({ canvasId }) => canvasId);

	const leave = (): CanvasDocumentsState => {
		const outerDocuments = reopenOuterCanvas(
			documents,
			opened,
			previousMain,
			embeddedCanvasStateCache.readState,
		);
		if (outerDocuments === null) {
			return closeOpenedCanvas(documents);
		}
		const outer = outerDocuments.opened;
		return syncOpenedCanvas(
			outerDocuments,
			cause === "history"
				? {
						...outer,
						state: selectLeftCanvas(
							outer.state,
							canvasIds[canvasIds.length - 1],
						),
					}
				: outer,
			previousMain,
			cause,
			embeddedRegistries,
			reduceOpened,
			embeddedCanvasStateCache,
		);
	};

	const embeddedDoc = readDocAtPath(
		main.objects,
		canvasIds,
		embeddedCanvasStateCache.readState,
	);
	if (embeddedDoc === null) {
		return leave();
	}

	const stayWith = (
		doc: CanvasDoc,
		state: CanvasControllerState,
		committed: DocSnapshot,
	): CanvasDocumentsState => {
		if (
			committed.textMeasurementGeneration === readTextMeasurementGeneration()
		) {
			embeddedCanvasStateCache.adoptState(doc, committed.source);
		}
		return {
			...documents,
			// The person is not looking at it: a history step that pans to what it changed
			// would leave the view elsewhere on coming back.
			main:
				main.viewport === previousMain.viewport
					? main
					: { ...main, viewport: previousMain.viewport },
			opened: {
				...opened,
				committed,
				state:
					state.history === main.history
						? state
						: { ...state, history: main.history },
			},
		};
	};

	const { objectMapper, objectContentResizer } = embeddedRegistries;
	const committedDoc = readCachedSnapshotDoc(opened.committed, objectMapper);
	const reused =
		embeddedDoc === committedDoc
			? null
			: canvasToStateReusing(embeddedDoc, objectMapper, objectContentResizer, {
					referenceDoc: committedDoc,
					committedObjects: opened.committed.source.objects,
					liveObjects: opened.state.objects,
					remeasure:
						opened.committed.textMeasurementGeneration !==
						readTextMeasurementGeneration(),
				});

	if (reused === null || reused.isSameAsReference) {
		const isOutOfSight =
			cause !== "document" &&
			canNavigateHistory(opened.state) &&
			hasChangeOutsideCanvasPath(
				previousMain.history.present.source,
				main.history.present.source,
				canvasIds,
				embeddedCanvasStateCache.readState,
			);
		if (isOutOfSight) {
			return leave();
		}
		return stayWith(
			embeddedDoc,
			opened.state,
			reused === null
				? opened.committed
				: { ...opened.committed, openedDoc: embeddedDoc, doc: null },
		);
	}

	if (cause !== "history") {
		const syncedState = reduceOpened(opened.state, {
			type: "SYNC_EXTERNAL",
			payload: reused.state,
			doc: embeddedDoc,
		});
		return stayWith(embeddedDoc, syncedState, syncedState.history.present);
	}
	const committed = createDocSnapshotFromState(reused.state, embeddedDoc);
	const previousState: CanvasControllerState = {
		...opened.state,
		history: historyOf(opened.committed),
	};
	return stayWith(
		embeddedDoc,
		settleTransition(
			restoreHistorySnapshot(
				previousState,
				historyOf(committed),
				embeddedRegistries,
			),
			previousState,
			embeddedRegistries,
		),
		committed,
	);
};
