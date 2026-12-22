import type { CanvasControllerState, DocSnapshotSource } from "../CanvasTypes";

/**
 * The document half of a state, every field of DocSnapshotSource named: one
 * the state leaves out (`opaqueObjects` of a document without any) comes back
 * as `undefined`, so spreading the result over another document's fields
 * clears it there.
 *
 * @param state - Anything holding a document's fields: a controller state, a
 *   mapped document, a history entry's `source`
 */
export const pickDocumentFields = (
	state: DocSnapshotSource,
): DocSnapshotSource =>
	({
		objects: state.objects,
		rootIds: state.rootIds,
		meta: state.meta,
		background: state.background,
		view: state.view,
		opaqueObjects: state.opaqueObjects,
		// Fails to compile when a field added to the document is missing here.
	}) satisfies Record<keyof DocSnapshotSource, unknown>;

/**
 * Puts another document on the canvas: only the document fields change, so
 * what pointed into the old objects (resetUiState) is the caller's to drop.
 *
 * @param state - The state whose document is replaced
 * @param source - The document to install; a field it lacks is cleared
 */
export const replaceDocumentFields = (
	state: CanvasControllerState,
	source: DocSnapshotSource,
): CanvasControllerState => ({ ...state, ...pickDocumentFields(source) });
