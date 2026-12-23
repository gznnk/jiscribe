import type { CanvasDoc } from "@jiscribe/doc";
import { readTextMeasurementGeneration } from "@jiscribe/doc";

import { canvasToDoc } from "../../states/canvas/CanvasMapper";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type {
	DocSnapshot,
	DocSnapshotScope,
	DocSnapshotSource,
} from "../CanvasTypes";
import { composeWholeFileSource } from "./projectSnapshotToScope";
import { pickDocumentFields } from "../utils/documentFields";

/**
 * Creates a history entry from a committed state, stamped with the text
 * measurement generation its boxes were measured under.
 *
 * @param source - The committed state; only the fields a snapshot holds are
 *   kept, so the rest of the controller state is not retained by history
 * @param openedDoc - The document this state was built from, held verbatim
 *   for the entry's whole life and answered in place of a rebuild (an entry
 *   the host's doc created); omitted, the Doc is built on first resolve
 * @param scope - The canvas object `source` was committed in, with its outer
 *   document; omitted, `source` is the whole document
 */
export const createDocSnapshotFromState = (
	source: DocSnapshotSource,
	openedDoc: CanvasDoc | null = null,
	scope: DocSnapshotScope | null = null,
): DocSnapshot => ({
	source: pickDocumentFields(source),
	scope,
	textMeasurementGeneration: readTextMeasurementGeneration(),
	openedDoc,
	doc: null,
});

/**
 * The entry as it is to be held once it leaves `present`: without its Doc
 * cache, so the past and future stacks hold state only. A new object rather
 * than a write, because the entry being left is still the present of the
 * state it was taken from.
 *
 * @returns The same entry when it holds no cache; otherwise a copy with `doc`
 *   null, sharing `source` (which is what keeps a history mark pinned to it).
 *   `openedDoc` is not a cache and stays
 */
export const dropDocCache = (snapshot: DocSnapshot): DocSnapshot =>
	snapshot.doc === null ? snapshot : { ...snapshot, doc: null };

/**
 * Returns the snapshot's CanvasDoc, always the whole file: the document it was
 * opened on when it has one, otherwise converted from the stored state on first
 * call, an entry committed inside a canvas object with its nested document put
 * in the frame. Memoizes by mutating the snapshot in place — a write-once,
 * idempotent cache fill (`canvasToDoc` gives an equal document each time), so
 * calling it from a reducer or a double-invoked StrictMode render is harmless.
 * The cache is only ever dropped by replacing the entry (dropDocCache), never by
 * writing to it.
 *
 * `mapper` is only consulted on the first (unresolved) call; once a snapshot is
 * memoized the mapper is irrelevant, so passing the canvas's own mapper each
 * time is safe.
 */
export const resolveDocSnapshot = (
	snapshot: DocSnapshot,
	mapper: ObjectMapperRegistry,
): CanvasDoc => {
	if (snapshot.openedDoc !== null) {
		return snapshot.openedDoc;
	}
	if (snapshot.doc !== null) {
		return snapshot.doc;
	}
	const resolvedDoc = canvasToDoc(
		composeWholeFileSource(snapshot, mapper),
		mapper,
		"file",
	);
	snapshot.doc = resolvedDoc;
	return resolvedDoc;
};
