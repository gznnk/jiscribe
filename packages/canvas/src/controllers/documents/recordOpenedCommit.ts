import type { CanvasDoc } from "@jiscribe/doc";

import type { EmbeddedCanvasStateCache } from "./CanvasDocumentsTypes";
import { replaceEmbeddedDoc } from "./replaceEmbeddedDoc";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { EmbeddedCanvasState } from "../../states/objects/primitives/canvas/EmbeddedCanvasState";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type { CanvasControllerState } from "../CanvasTypes";
import { readCachedSnapshotDoc } from "../history/readCachedSnapshotDoc";
import { recordHistoryIfNeeded } from "../history/recordHistoryIfNeeded";

/** Prefix of the coalesce key a run of edits in an opened canvas keeps in the file's history. */
const OPENED_CANVAS_COALESCE_PREFIX = "openedCanvas";

/**
 * The objects of a document with another document in the canvas `canvasIds` leads to.
 * Every embedded document on the way is replaced by one holding the change, its
 * mapped state handed to the cache with it: only the canvas on the way is new there,
 * so that an edit maps none of them anew.
 *
 * @param objects - The objects of the document the first canvas sits in
 * @param canvasIds - The canvas objects one in another; each is there
 * @param embeddedDoc - What the last of them is to hold
 */
const replaceDocAtPath = (
	objects: Record<string, ObjectState>,
	[canvasId, ...innerCanvasIds]: readonly string[],
	embeddedDoc: CanvasDoc,
	embeddedCanvasStateCache: EmbeddedCanvasStateCache,
): Record<string, ObjectState> => {
	const embeddedCanvas = objects[canvasId] as EmbeddedCanvasState;
	const withDoc = (doc: CanvasDoc): Record<string, ObjectState> => {
		const replaced: EmbeddedCanvasState = { ...embeddedCanvas, doc };
		return { ...objects, [canvasId]: replaced };
	};
	if (innerCanvasIds.length === 0) {
		return withDoc(embeddedDoc);
	}
	const state = embeddedCanvasStateCache.readState(embeddedCanvas.doc);
	const innerObjects = replaceDocAtPath(
		state.objects,
		innerCanvasIds,
		embeddedDoc,
		embeddedCanvasStateCache,
	);
	const [innerCanvasId] = innerCanvasIds;
	const doc = replaceEmbeddedDoc(
		embeddedCanvas.doc,
		innerCanvasId,
		(innerObjects[innerCanvasId] as EmbeddedCanvasState).doc,
	);
	embeddedCanvasStateCache.adoptState(doc, { ...state, objects: innerObjects });
	return withDoc(doc);
};

/**
 * Puts an edit committed in the opened canvas into the main document, as one
 * edit of its frame: one entry of the history, one save request. Edits the opened
 * document coalesces into one (a held arrow key) stay one here as well.
 *
 * @param main - The main document before the edit
 * @param canvasIds - The canvas objects opened one in another, the one the edit was
 *   made in last
 * @param openedState - The opened document right after the edit; its
 *   `history.present` is the entry the edit made
 * @param objectMapper - The opened document's mapper (deriveEmbeddedCanvasRegistries),
 *   not the main document's: each reuses the nodes of its own last conversion
 * @param embeddedCanvasStateCache - Takes in the state of every document the edit made, so
 *   that what it left alone is not rendered again in its frame
 */
export const recordOpenedCommit = (
	main: CanvasControllerState,
	canvasIds: readonly string[],
	openedState: CanvasControllerState,
	objectMapper: ObjectMapperRegistry,
	embeddedCanvasStateCache: EmbeddedCanvasStateCache,
): CanvasControllerState => {
	const { recorded } = openedState.historyCoalesce;
	const { present } = openedState.history;
	const openedDoc = readCachedSnapshotDoc(present, objectMapper);
	// The entry was made by this very action, so its boxes are of the current measurement.
	embeddedCanvasStateCache.adoptState(openedDoc, present.source);
	const committedMain: CanvasControllerState = {
		...main,
		objects: replaceDocAtPath(
			main.objects,
			canvasIds,
			openedDoc,
			embeddedCanvasStateCache,
		),
		commitVersion: main.commitVersion + 1,
		historyCoalesce: {
			...main.historyCoalesce,
			pending:
				recorded === null
					? null
					: `${OPENED_CANVAS_COALESCE_PREFIX}:${canvasIds.at(-1)}:${recorded.key}`,
		},
	};
	return recordHistoryIfNeeded(committedMain, main);
};
