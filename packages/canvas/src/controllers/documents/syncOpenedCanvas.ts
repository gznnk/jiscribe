import { readTextMeasurementGeneration } from "@jiscribe/doc";

import type {
	CanvasDocumentsState,
	OpenedCanvas,
} from "./CanvasDocumentsTypes";
import { closeOpenedCanvas } from "./closeOpenedCanvas";
import { hasChangeOutsideEmbeddedCanvas } from "./hasChangeOutsideEmbeddedCanvas";
import { canvasToStateReusing } from "../../states/canvas/CanvasMapper";
import { isEmbeddedCanvasState } from "../../states/objects/primitives/canvas/EmbeddedCanvasState";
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
 * it is when that is the same, or closes.
 *
 * It closes when the frame is gone. It also closes when a step of the history
 * changed something out of its sight and nothing in it, so that the person sees what
 * the step did; not in the middle of a drag or a text edit, which only a host's
 * answer can arrive in.
 *
 * @param documents - With `main` already changed, and a canvas opened
 * @param opened - The canvas opened in `documents`
 * @param previousMain - `main` before the change
 * @param cause - See {@link MainChangeCause}; it also decides what the opened
 *   screen keeps: a step of the canvas's own history leaves the selection and
 *   reveals what changed, a document from the host resets both, as on the file's
 *   own screen
 * @param embeddedRegistries - The registries the opened document is edited with
 * @param reduceOpened - The reducer of the opened document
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
): CanvasDocumentsState => {
	const { main } = documents;
	const embeddedCanvas = main.objects[opened.canvasId];
	if (!isEmbeddedCanvasState(embeddedCanvas)) {
		return closeOpenedCanvas(documents);
	}

	const stayWith = (
		state: CanvasControllerState,
		committed: DocSnapshot,
	): CanvasDocumentsState => ({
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
	});

	const { objectMapper, objectContentResizer } = embeddedRegistries;
	const committedDoc = readCachedSnapshotDoc(
		opened.committed,
		objectMapper,
		"embedded",
	);
	const reused =
		embeddedCanvas.doc === committedDoc
			? null
			: canvasToStateReusing(
					embeddedCanvas.doc,
					objectMapper,
					objectContentResizer,
					{
						referenceDoc: committedDoc,
						committedObjects: opened.committed.source.objects,
						liveObjects: opened.state.objects,
						remeasure:
							opened.committed.textMeasurementGeneration !==
							readTextMeasurementGeneration(),
					},
				);

	if (reused === null || reused.isSameAsReference) {
		const isOutOfSight =
			cause !== "document" &&
			canNavigateHistory(opened.state) &&
			hasChangeOutsideEmbeddedCanvas(
				previousMain.history.present.source,
				main.history.present.source,
				opened.canvasId,
			);
		if (isOutOfSight) {
			return closeOpenedCanvas(documents);
		}
		return stayWith(
			opened.state,
			reused === null
				? opened.committed
				: { ...opened.committed, openedDoc: embeddedCanvas.doc, doc: null },
		);
	}

	if (cause !== "history") {
		const syncedState = reduceOpened(opened.state, {
			type: "SYNC_EXTERNAL",
			payload: reused.state,
			doc: embeddedCanvas.doc,
		});
		return stayWith(syncedState, syncedState.history.present);
	}
	const committed = createDocSnapshotFromState(
		reused.state,
		embeddedCanvas.doc,
	);
	const previousState: CanvasControllerState = {
		...opened.state,
		history: historyOf(opened.committed),
	};
	return stayWith(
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
