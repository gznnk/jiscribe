import type {
	CanvasFileAction,
	CanvasFileState,
	NestedCanvasStateReader,
	OpenedCanvas,
} from "./CanvasFileTypes";
import { closeOpenedCanvas } from "./closeOpenedCanvas";
import { openNestedCanvas } from "./openNestedCanvas";
import { recordOpenedCommit } from "./recordOpenedCommit";
import { shareAcrossDocuments } from "./shareAcrossDocuments";
import { type OuterChangeCause, syncOpenedCanvas } from "./syncOpenedCanvas";
import type { CanvasControllerState, FileRequest } from "../CanvasTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import { createCanvasReducer } from "../reducer/canvasReducer";
import type { CanvasRegistries } from "../registries/CanvasRegistries";

/** Splits a reduced state into the state to hold and what it asks of the file. */
const takeFileRequest = (
	state: CanvasControllerState,
): { state: CanvasControllerState; request: FileRequest | null } =>
	state.fileRequest === null
		? { state, request: null }
		: { state: { ...state, fileRequest: null }, request: state.fileRequest };

/** Whether an action on the opened document was the person doing something in it. */
const hasPersonActed = (
	previousState: CanvasControllerState,
	state: CanvasControllerState,
): boolean =>
	state.selection !== previousState.selection ||
	state.mode !== previousState.mode ||
	state.drag !== previousState.drag ||
	state.isPressHeld !== previousState.isPressHeld ||
	state.commitVersion !== previousState.commitVersion;

/**
 * Builds the root reducer of one `CanvasFile`, holding the file's own document and
 * the `canvas` object opened over it. Each goes through canvasReducer as if it were
 * alone; what one document cannot do by itself happens here, within the same
 * action: an edit made in the opened canvas becomes an edit of the file, undo and
 * redo move the file's one history from either, and a change of the file reaches
 * the opened canvas.
 *
 * @param registries - The canvas's registry bundle
 * @param nestedRegistries - The bundle an opened canvas is edited with
 *   (deriveNestedCanvasRegistries of the same one)
 * @param readNestedState - Maps the document an opened canvas starts from. The same
 *   objects for the same document, or an edit in it renders its whole frame anew
 */
export const createCanvasFileReducer = (
	registries: CanvasRegistries,
	nestedRegistries: CanvasRegistries,
	readNestedState: NestedCanvasStateReader,
) => {
	const reduceOuter = createCanvasReducer(registries);
	const reduceOpened = createCanvasReducer(nestedRegistries);

	/** The file with the opened document at `state`, and in the file what that committed. */
	const adoptOpenedState = (
		file: CanvasFileState,
		opened: OpenedCanvas,
		state: CanvasControllerState,
	): CanvasFileState => {
		const hasCommitted = state.commitVersion !== opened.state.commitVersion;
		const outer = hasCommitted
			? recordOpenedCommit(
					file.outer,
					opened.frameId,
					state,
					registries.objectMapper,
				)
			: file.outer;
		return {
			...file,
			outer: shareAcrossDocuments(state, outer),
			opened: {
				...opened,
				committed: hasCommitted ? state.history.present : opened.committed,
				state:
					state.history === outer.history
						? state
						: { ...state, history: outer.history },
			},
		};
	};

	/** The file with its own document at `outer`, and the opened canvas in line with it. */
	const adoptOuterState = (
		file: CanvasFileState,
		opened: OpenedCanvas,
		outer: CanvasControllerState,
		cause: OuterChangeCause,
	): CanvasFileState => {
		const syncedFile =
			outer.history === file.outer.history
				? { ...file, outer }
				: syncOpenedCanvas(
						{ ...file, outer },
						opened,
						file.outer,
						cause,
						nestedRegistries,
						reduceOpened,
					);
		if (syncedFile.opened === null) {
			return syncedFile;
		}
		const { state } = syncedFile.opened;
		const sharedState = shareAcrossDocuments(syncedFile.outer, state);
		return sharedState === state
			? syncedFile
			: { ...syncedFile, opened: { ...syncedFile.opened, state: sharedState } };
	};

	/** Moves the file's history on a request made in the opened canvas. */
	const moveHistory = (
		file: CanvasFileState,
		opened: OpenedCanvas,
		action: CanvasAction,
	): CanvasFileState => {
		const outer = reduceOuter(file.outer, action);
		return outer.history === file.outer.history
			? file
			: adoptOuterState(file, opened, outer, "history");
	};

	const carryOutOpenedRequest = (
		file: CanvasFileState,
		opened: OpenedCanvas,
		request: FileRequest,
	): CanvasFileState => {
		switch (request.kind) {
			case "closeCanvas":
				return closeOpenedCanvas({
					...file,
					outer: {
						...file.outer,
						selection: { objectIds: [opened.frameId], part: null },
						multiSelectGroup: null,
						selectionPolyRotation: null,
					},
				});
			case "undo":
			case "redo":
				return moveHistory(file, opened, {
					type: "COMMAND",
					commandId: request.kind,
				});
			case "revertHistory":
				return moveHistory(file, opened, {
					type: "REVERT_HISTORY",
					entry: request.entry,
				});
			case "openCanvas":
				// An opened canvas holds none to open.
				return file;
		}
	};

	const reduceOpenedAction = (
		file: CanvasFileState,
		opened: OpenedCanvas,
		action: CanvasAction,
	): CanvasFileState => {
		const reducedState = reduceOpened(opened.state, action);
		if (reducedState === opened.state) {
			return file;
		}
		const { state, request } = takeFileRequest(reducedState);
		const adoptedFile = adoptOpenedState(file, opened, state);
		const countedFile =
			file.awaitedHostHistoryCount > 0 && hasPersonActed(opened.state, state)
				? { ...adoptedFile, awaitedHostHistoryCount: 0 }
				: adoptedFile;
		return request === null || countedFile.opened === null
			? countedFile
			: carryOutOpenedRequest(countedFile, countedFile.opened, request);
	};

	const reduceOuterAction = (
		file: CanvasFileState,
		action: CanvasAction,
	): CanvasFileState => {
		const { opened } = file;
		if (opened !== null) {
			switch (action.type) {
				case "LOAD_DOCUMENT":
					// Another document, whatever ids the two share.
					return closeOpenedCanvas({
						...file,
						outer: reduceOuter(file.outer, action),
					});
				case "SET_HOST_VIEW_ONLY": {
					if (!action.isViewOnly) {
						break;
					}
					// The host's preview is of the file. What is open in the canvas is
					// committed as it is on the file's own screen, before that one enters.
					const settledFile = adoptOpenedState(
						file,
						opened,
						reduceOpened(opened.state, action),
					);
					return closeOpenedCanvas({
						...settledFile,
						outer: reduceOuter(settledFile.outer, action),
					});
				}
				case "SYNC_EXTERNAL": {
					const isHostHistory = file.awaitedHostHistoryCount > 0;
					const syncedFile = adoptOuterState(
						file,
						opened,
						reduceOuter(file.outer, action),
						isHostHistory ? "hostHistory" : "document",
					);
					return isHostHistory && syncedFile.opened !== null
						? {
								...syncedFile,
								awaitedHostHistoryCount: file.awaitedHostHistoryCount - 1,
							}
						: syncedFile;
				}
			}
		}
		const { state: outer, request } = takeFileRequest(
			reduceOuter(file.outer, action),
		);
		if (opened !== null) {
			return outer === file.outer
				? file
				: adoptOuterState(
						file,
						opened,
						outer,
						// An edit of the file's own document is no step of the history to show.
						outer.commitVersion === file.outer.commitVersion
							? "history"
							: "document",
					);
		}
		if (request?.kind === "openCanvas") {
			return openNestedCanvas(
				{ ...file, outer },
				request.frameId,
				nestedRegistries,
				readNestedState,
			);
		}
		return outer === file.outer ? file : { ...file, outer };
	};

	return (file: CanvasFileState, action: CanvasFileAction): CanvasFileState => {
		const { opened } = file;
		switch (action.type) {
			case "OUTER":
				return reduceOuterAction(file, action.action);
			case "OPENED":
				return opened === null || opened.openKey !== action.openKey
					? file
					: reduceOpenedAction(file, opened, action.action);
			case "REMEASURE_TEXT": {
				const outer = reduceOuter(file.outer, action);
				const openedState = opened && reduceOpened(opened.state, action);
				return outer === file.outer && openedState === (opened?.state ?? null)
					? file
					: {
							...file,
							outer,
							opened:
								opened === null || openedState === null
									? null
									: { ...opened, state: openedState },
						};
			}
			case "HOST_HISTORY_REQUESTED":
				return opened === null
					? file
					: {
							...file,
							awaitedHostHistoryCount: file.awaitedHostHistoryCount + 1,
						};
		}
	};
};
