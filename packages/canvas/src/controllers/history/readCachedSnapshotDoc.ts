import type { CanvasDoc } from "@jiscribe/doc";

import { canvasToDoc } from "../../states/canvas/CanvasMapper";
import type { ConvertedDocumentKind } from "../../states/canvas/utils/readCachedConvertedNodes";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type { DocSnapshot } from "../CanvasTypes";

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
 * Returns the snapshot's CanvasDoc: the document it was opened on when it has
 * one, otherwise converted from the stored state on first call. The conversion
 * is kept in the snapshot's own `doc` — a write-once, idempotent fill
 * (`canvasToDoc` gives an equal document each time), so calling it from a reducer
 * or a double-invoked StrictMode render is harmless. The cache is only ever
 * dropped by replacing the entry (dropDocCache), never by writing to it.
 *
 * `mapper` is only consulted on the first (unresolved) call; once a snapshot is
 * memoized the mapper is irrelevant, so passing the canvas's own mapper each
 * time is safe. `kind` says which document of the file the entry is of, and is
 * only consulted on that first call too (see canvasToDoc).
 */
export const readCachedSnapshotDoc = (
	snapshot: DocSnapshot,
	mapper: ObjectMapperRegistry,
	kind: ConvertedDocumentKind,
): CanvasDoc => {
	if (snapshot.openedDoc !== null) {
		return snapshot.openedDoc;
	}
	if (snapshot.doc !== null) {
		return snapshot.doc;
	}
	const resolvedDoc = canvasToDoc(snapshot.source, mapper, kind);
	snapshot.doc = resolvedDoc;
	return resolvedDoc;
};
