import type { CanvasDoc } from "@jiscribe/doc";
import { readTextMeasurementGeneration } from "@jiscribe/doc";

import type { DocSnapshot, DocSnapshotSource } from "../CanvasTypes";

/**
 * Creates a history entry from a committed state, stamped with the text
 * measurement generation its boxes were measured under.
 *
 * @param source - The committed state; only the fields a snapshot holds are
 *   kept, so the rest of the controller state is not retained by history
 * @param openedDoc - The document this state was built from, held verbatim
 *   for the entry's whole life and answered in place of a rebuild (an entry
 *   the host's doc created); omitted, the Doc is built from `source` on first
 *   resolve
 */
export const createDocSnapshotFromState = (
	source: DocSnapshotSource,
	openedDoc: CanvasDoc | null = null,
): DocSnapshot => ({
	source: {
		objects: source.objects,
		rootIds: source.rootIds,
		meta: source.meta,
		background: source.background,
		view: source.view,
		opaqueObjects: source.opaqueObjects,
	},
	textMeasurementGeneration: readTextMeasurementGeneration(),
	openedDoc,
	doc: null,
});
