import type {
	CanvasDocumentsAction,
	CanvasDocumentsState,
	EmbeddedCanvasStateCache,
	OpenedCanvas,
} from "./CanvasDocumentsTypes";
import { closeOpenedCanvas } from "./closeOpenedCanvas";
import { openEmbeddedCanvas } from "./openEmbeddedCanvas";
import { recordOpenedCommit } from "./recordOpenedCommit";
import { reopenOuterCanvas } from "./reopenOuterCanvas";
import { selectLeftCanvas } from "./selectLeftCanvas";
import { shareAcrossDocuments } from "./shareAcrossDocuments";
import { type MainChangeCause, syncOpenedCanvas } from "./syncOpenedCanvas";
import type {
	CanvasControllerState,
	CrossDocumentRequest,
} from "../CanvasTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import { createCanvasReducer } from "../reducer/canvasReducer";
import type { CanvasRegistries } from "../registries/CanvasRegistries";

/** Splits a reduced state into the state to hold and what it asks of the file. */
const takeCrossDocumentRequest = (
	state: CanvasControllerState,
): { state: CanvasControllerState; request: CrossDocumentRequest | null } =>
	state.crossDocumentRequest === null
		? { state, request: null }
		: {
				state: { ...state, crossDocumentRequest: null },
				request: state.crossDocumentRequest,
			};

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
 * Builds the root reducer of one `<Canvas>`, holding the main document and
 * the `canvas` object opened over it. Each goes through canvasReducer as if it were
 * alone; what one document cannot do by itself happens here, within the same
 * action: an edit made in the opened canvas becomes an edit of the file, undo and
 * redo move the file's one history from either, and a change of the file reaches
 * the opened canvas.
 *
 * @param registries - The canvas's registry bundle
 * @param embeddedRegistries - The bundle an opened canvas is edited with
 *   (deriveEmbeddedCanvasRegistries of the same one)
 * @param embeddedCanvasStateCache - Maps the document an opened canvas starts from: the same
 *   objects for the same document, or an edit in it renders its whole frame anew. For
 *   the same reason it is handed the state of each document an edit makes
 */
export const createCanvasDocumentsReducer = (
	registries: CanvasRegistries,
	embeddedRegistries: CanvasRegistries,
	embeddedCanvasStateCache: EmbeddedCanvasStateCache,
) => {
	const reduceMain = createCanvasReducer(registries);
	const reduceOpened = createCanvasReducer(embeddedRegistries);

	/** The file with the opened document at `state`, and in the file what that committed. */
	const adoptOpenedState = (
		documents: CanvasDocumentsState,
		opened: OpenedCanvas,
		state: CanvasControllerState,
	): CanvasDocumentsState => {
		const hasCommitted = state.commitVersion !== opened.state.commitVersion;
		const main = hasCommitted
			? recordOpenedCommit(
					documents.main,
					opened.path.map(({ canvasId }) => canvasId),
					state,
					embeddedRegistries.objectMapper,
					embeddedCanvasStateCache,
				)
			: documents.main;
		return {
			...documents,
			main: shareAcrossDocuments(state, main),
			opened: {
				...opened,
				committed: hasCommitted ? state.history.present : opened.committed,
				state:
					state.history === main.history
						? state
						: { ...state, history: main.history },
			},
		};
	};

	/** The file with its own document at `main`, and the opened canvas in line with it. */
	const adoptMainState = (
		documents: CanvasDocumentsState,
		opened: OpenedCanvas,
		main: CanvasControllerState,
		cause: MainChangeCause,
	): CanvasDocumentsState => {
		const syncedDocuments =
			main.history === documents.main.history
				? { ...documents, main }
				: syncOpenedCanvas(
						{ ...documents, main },
						opened,
						documents.main,
						cause,
						embeddedRegistries,
						reduceOpened,
						embeddedCanvasStateCache,
					);
		if (syncedDocuments.opened === null) {
			return syncedDocuments;
		}
		const { state } = syncedDocuments.opened;
		const sharedState = shareAcrossDocuments(syncedDocuments.main, state);
		return sharedState === state
			? syncedDocuments
			: {
					...syncedDocuments,
					opened: { ...syncedDocuments.opened, state: sharedState },
				};
	};

	/** Moves the file's history on a request made in the opened canvas. */
	const moveHistory = (
		documents: CanvasDocumentsState,
		opened: OpenedCanvas,
		action: CanvasAction,
	): CanvasDocumentsState => {
		const main = reduceMain(documents.main, action);
		return main.history === documents.main.history
			? documents
			: adoptMainState(documents, opened, main, "history");
	};

	/** Leaves the opened canvas for the document it is in, where it is then selected. */
	const goBack = (
		documents: CanvasDocumentsState,
		opened: OpenedCanvas,
	): CanvasDocumentsState => {
		const { canvasId } = opened.path[opened.path.length - 1];
		const outerDocuments = reopenOuterCanvas(
			documents,
			opened,
			documents.main,
			embeddedCanvasStateCache.readState,
		);
		if (outerDocuments === null) {
			return closeOpenedCanvas({
				...documents,
				main: selectLeftCanvas(documents.main, canvasId),
			});
		}
		const outer = outerDocuments.opened;
		return {
			...outerDocuments,
			opened: { ...outer, state: selectLeftCanvas(outer.state, canvasId) },
			awaitedHostHistoryCount: 0,
		};
	};

	const carryOutOpenedRequest = (
		documents: CanvasDocumentsState,
		opened: OpenedCanvas,
		request: CrossDocumentRequest,
	): CanvasDocumentsState => {
		switch (request.kind) {
			case "closeCanvas":
				return goBack(documents, opened);
			case "undo":
			case "redo":
				return moveHistory(documents, opened, {
					type: "COMMAND",
					commandId: request.kind,
				});
			case "revertHistory":
				return moveHistory(documents, opened, {
					type: "REVERT_HISTORY",
					entry: request.entry,
				});
			case "openCanvas":
				return openEmbeddedCanvas(
					documents,
					request.canvasId,
					embeddedRegistries,
					embeddedCanvasStateCache.readState,
				);
		}
	};

	const reduceOpenedAction = (
		documents: CanvasDocumentsState,
		opened: OpenedCanvas,
		action: CanvasAction,
	): CanvasDocumentsState => {
		const reducedState = reduceOpened(opened.state, action);
		if (reducedState === opened.state) {
			return documents;
		}
		const { state, request } = takeCrossDocumentRequest(reducedState);
		const adoptedDocuments = adoptOpenedState(documents, opened, state);
		const countedDocuments =
			documents.awaitedHostHistoryCount > 0 &&
			hasPersonActed(opened.state, state)
				? { ...adoptedDocuments, awaitedHostHistoryCount: 0 }
				: adoptedDocuments;
		return request === null || countedDocuments.opened === null
			? countedDocuments
			: carryOutOpenedRequest(
					countedDocuments,
					countedDocuments.opened,
					request,
				);
	};

	const reduceMainAction = (
		documents: CanvasDocumentsState,
		action: CanvasAction,
	): CanvasDocumentsState => {
		const { opened } = documents;
		if (opened !== null) {
			switch (action.type) {
				case "LOAD_DOCUMENT":
					// Another document, whatever ids the two share.
					return closeOpenedCanvas({
						...documents,
						main: reduceMain(documents.main, action),
					});
				case "SET_HOST_VIEW_ONLY": {
					if (!action.isViewOnly) {
						break;
					}
					// The host's preview is of the file. What is open in the canvas is
					// committed as it is on the main document's screen, before that one enters.
					const settledDocuments = adoptOpenedState(
						documents,
						opened,
						reduceOpened(opened.state, action),
					);
					return closeOpenedCanvas({
						...settledDocuments,
						main: reduceMain(settledDocuments.main, action),
					});
				}
				case "SYNC_EXTERNAL": {
					const isHostHistory = documents.awaitedHostHistoryCount > 0;
					const syncedDocuments = adoptMainState(
						documents,
						opened,
						reduceMain(documents.main, action),
						isHostHistory ? "hostHistory" : "document",
					);
					return isHostHistory && syncedDocuments.opened !== null
						? {
								...syncedDocuments,
								awaitedHostHistoryCount: documents.awaitedHostHistoryCount - 1,
							}
						: syncedDocuments;
				}
			}
		}
		const { state: main, request } = takeCrossDocumentRequest(
			reduceMain(documents.main, action),
		);
		if (opened !== null) {
			return main === documents.main
				? documents
				: adoptMainState(
						documents,
						opened,
						main,
						// An edit of the main document is no step of the history to show.
						main.commitVersion === documents.main.commitVersion
							? "history"
							: "document",
					);
		}
		if (request?.kind === "openCanvas") {
			return openEmbeddedCanvas(
				{ ...documents, main },
				request.canvasId,
				embeddedRegistries,
				embeddedCanvasStateCache.readState,
			);
		}
		return main === documents.main ? documents : { ...documents, main };
	};

	return (
		documents: CanvasDocumentsState,
		action: CanvasDocumentsAction,
	): CanvasDocumentsState => {
		const { opened } = documents;
		switch (action.type) {
			case "MAIN":
				return reduceMainAction(documents, action.action);
			case "OPENED":
				return opened === null || opened.openKey !== action.openKey
					? documents
					: reduceOpenedAction(documents, opened, action.action);
			case "REMEASURE_TEXT": {
				const main = reduceMain(documents.main, action);
				const openedState = opened && reduceOpened(opened.state, action);
				return main === documents.main &&
					openedState === (opened?.state ?? null)
					? documents
					: {
							...documents,
							main,
							opened:
								opened === null || openedState === null
									? null
									: { ...opened, state: openedState },
						};
			}
			case "HOST_HISTORY_REQUESTED":
				return opened === null
					? documents
					: {
							...documents,
							awaitedHostHistoryCount: documents.awaitedHostHistoryCount + 1,
						};
		}
	};
};
