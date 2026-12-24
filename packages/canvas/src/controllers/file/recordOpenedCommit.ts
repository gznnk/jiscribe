import type { OpenedCanvas } from "./CanvasFileTypes";
import type { NestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type { CanvasControllerState } from "../CanvasTypes";
import { readCachedSnapshotDoc } from "../history/readCachedSnapshotDoc";
import { recordHistoryIfNeeded } from "../history/recordHistoryIfNeeded";

/** Prefix of the coalesce key a run of edits in an opened canvas keeps in the file's history. */
const OPENED_CANVAS_COALESCE_PREFIX = "openedCanvas";

/**
 * Puts an edit committed in the opened canvas into the file's own document, as one
 * edit of its frame: one entry of the history, one save request. Edits the opened
 * document coalesces into one (a held arrow key) stay one here as well.
 *
 * @param outer - The file's own document before the edit
 * @param frameId - The `canvas` object the edit was made in
 * @param openedState - The opened document right after the edit; its
 *   `history.present` is the entry the edit made
 * @param objectMapper - The canvas's own mapper, for the document's saved form
 */
export const recordOpenedCommit = (
	outer: CanvasControllerState,
	frameId: OpenedCanvas["frameId"],
	openedState: CanvasControllerState,
	objectMapper: ObjectMapperRegistry,
): CanvasControllerState => {
	const { recorded } = openedState.historyCoalesce;
	const frame: NestedCanvasState = {
		...(outer.objects[frameId] as NestedCanvasState),
		doc: readCachedSnapshotDoc(
			openedState.history.present,
			objectMapper,
			"nested",
		),
	};
	const committedOuter: CanvasControllerState = {
		...outer,
		objects: { ...outer.objects, [frameId]: frame },
		commitVersion: outer.commitVersion + 1,
		historyCoalesce: {
			...outer.historyCoalesce,
			pending:
				recorded === null
					? null
					: `${OPENED_CANVAS_COALESCE_PREFIX}:${frameId}:${recorded.key}`,
		},
	};
	return recordHistoryIfNeeded(committedOuter, outer);
};
