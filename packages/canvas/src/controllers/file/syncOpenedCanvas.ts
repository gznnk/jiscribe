import { readTextMeasurementGeneration } from "@jiscribe/doc";

import type { CanvasFileState, OpenedCanvas } from "./CanvasFileTypes";
import { changesOutsideFrame } from "./changesOutsideFrame";
import { closeOpenedCanvas } from "./closeOpenedCanvas";
import { canvasToStateReusing } from "../../states/canvas/CanvasMapper";
import { isNestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";
import type {
	CanvasControllerState,
	DocSnapshot,
	HistoryState,
} from "../CanvasTypes";
import {
	createDocSnapshotFromState,
	resolveDocSnapshot,
} from "../history/resolveDocSnapshot";
import { restoreHistorySnapshot } from "../history/restoreHistorySnapshot";
import type { CanvasAction } from "../reducer/CanvasActions";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import { settleTransition } from "../settle/settleTransition";
import { isDrawingPath } from "../utils/uiState/isDrawingPath";

/**
 * Why the file's own document changed under the opened one:
 *
 * - `history`: an undo, a redo or a revert of the canvas's own
 * - `document`: the host handed in another version of the file
 * - `hostHistory`: the same, in answer to an undo or a redo handed to the host
 */
export type OuterChangeCause = "history" | "document" | "hostHistory";

/** Whether the opened canvas is in the middle of something closing it would throw away. */
const isMidOperation = (state: CanvasControllerState): boolean =>
	state.drag !== null || state.mode.kind === "textEdit" || isDrawingPath(state);

/** A history holding the one entry: what the opened document has in place of a stack of its own. */
const historyOf = (present: DocSnapshot): HistoryState => ({
	past: [],
	present,
	future: [],
});

/**
 * Brings the opened canvas in line with the file's own document after that one
 * changed under it: the opened screen takes over what its frame holds now, stays as
 * it is when that is the same, or closes.
 *
 * It closes when the frame is gone. It also closes when a step of the history
 * changed something out of its sight and nothing in it, so that the person sees what
 * the step did; not in the middle of a drag or a text edit, which only a host's
 * answer can arrive in.
 *
 * @param file - With `outer` already changed, and a canvas opened
 * @param opened - The canvas opened in `file`
 * @param previousOuter - `outer` before the change
 * @param cause - See {@link OuterChangeCause}; it also decides what the opened
 *   screen keeps: a step of the canvas's own history leaves the selection and
 *   reveals what changed, a document from the host resets both, as on the file's
 *   own screen
 * @param nestedRegistries - The registries the opened document is edited with
 * @param reduceOpened - The reducer of the opened document
 */
export const syncOpenedCanvas = (
	file: CanvasFileState,
	opened: OpenedCanvas,
	previousOuter: CanvasControllerState,
	cause: OuterChangeCause,
	nestedRegistries: CanvasRegistries,
	reduceOpened: (
		state: CanvasControllerState,
		action: CanvasAction,
	) => CanvasControllerState,
): CanvasFileState => {
	const { outer } = file;
	const frame = outer.objects[opened.frameId];
	if (!isNestedCanvasState(frame)) {
		return closeOpenedCanvas(file);
	}

	const stayWith = (
		state: CanvasControllerState,
		committed: DocSnapshot,
	): CanvasFileState => ({
		...file,
		// The person is not looking at it: a history step that pans to what it changed
		// would leave the view elsewhere on coming back.
		outer:
			outer.viewport === previousOuter.viewport
				? outer
				: { ...outer, viewport: previousOuter.viewport },
		opened: {
			...opened,
			committed,
			state:
				state.history === outer.history
					? state
					: { ...state, history: outer.history },
		},
	});

	const { objectMapper, objectContentResizer } = nestedRegistries;
	const committedDoc = resolveDocSnapshot(
		opened.committed,
		objectMapper,
		"nested",
	);
	const reused =
		frame.doc === committedDoc
			? null
			: canvasToStateReusing(frame.doc, objectMapper, objectContentResizer, {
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
			!isMidOperation(opened.state) &&
			changesOutsideFrame(
				previousOuter.history.present.source,
				outer.history.present.source,
				opened.frameId,
			);
		if (isOutOfSight) {
			return closeOpenedCanvas(file);
		}
		return stayWith(
			opened.state,
			reused === null
				? opened.committed
				: { ...opened.committed, openedDoc: frame.doc, doc: null },
		);
	}

	if (cause !== "history") {
		const syncedState = reduceOpened(opened.state, {
			type: "SYNC_EXTERNAL",
			payload: reused.state,
			doc: frame.doc,
		});
		return stayWith(syncedState, syncedState.history.present);
	}
	const committed = createDocSnapshotFromState(reused.state, frame.doc);
	const previousState: CanvasControllerState = {
		...opened.state,
		history: historyOf(opened.committed),
	};
	return stayWith(
		settleTransition(
			restoreHistorySnapshot(
				previousState,
				historyOf(committed),
				nestedRegistries,
			),
			previousState,
			nestedRegistries,
		),
		committed,
	);
};
