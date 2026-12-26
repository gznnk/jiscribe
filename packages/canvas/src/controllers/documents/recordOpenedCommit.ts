import type { OpenedCanvas } from "./CanvasDocumentsTypes";
import type { EmbeddedCanvasState } from "../../states/objects/primitives/canvas/EmbeddedCanvasState";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type { CanvasControllerState } from "../CanvasTypes";
import { readCachedSnapshotDoc } from "../history/readCachedSnapshotDoc";
import { recordHistoryIfNeeded } from "../history/recordHistoryIfNeeded";

/** Prefix of the coalesce key a run of edits in an opened canvas keeps in the file's history. */
const OPENED_CANVAS_COALESCE_PREFIX = "openedCanvas";

/**
 * Puts an edit committed in the opened canvas into the main document, as one
 * edit of its frame: one entry of the history, one save request. Edits the opened
 * document coalesces into one (a held arrow key) stay one here as well.
 *
 * @param main - The main document before the edit
 * @param canvasId - The `canvas` object the edit was made in
 * @param openedState - The opened document right after the edit; its
 *   `history.present` is the entry the edit made
 * @param objectMapper - The opened document's mapper (deriveEmbeddedCanvasRegistries),
 *   not the main document's: each reuses the nodes of its own last conversion
 */
export const recordOpenedCommit = (
	main: CanvasControllerState,
	canvasId: OpenedCanvas["canvasId"],
	openedState: CanvasControllerState,
	objectMapper: ObjectMapperRegistry,
): CanvasControllerState => {
	const { recorded } = openedState.historyCoalesce;
	const embeddedCanvas: EmbeddedCanvasState = {
		...(main.objects[canvasId] as EmbeddedCanvasState),
		doc: readCachedSnapshotDoc(openedState.history.present, objectMapper),
	};
	const committedMain: CanvasControllerState = {
		...main,
		objects: { ...main.objects, [canvasId]: embeddedCanvas },
		commitVersion: main.commitVersion + 1,
		historyCoalesce: {
			...main.historyCoalesce,
			pending:
				recorded === null
					? null
					: `${OPENED_CANVAS_COALESCE_PREFIX}:${canvasId}:${recorded.key}`,
		},
	};
	return recordHistoryIfNeeded(committedMain, main);
};
