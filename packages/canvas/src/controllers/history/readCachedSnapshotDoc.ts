import type { CanvasDoc } from "@jiscribe/doc";

import { canvasToDoc } from "../../states/canvas/CanvasMapper";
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
 * memoized the mapper is irrelevant. It has to be the mapper of the document the
 * snapshot belongs to: the main document's and an opened canvas's are different
 * instances (deriveEmbeddedCanvasRegistries), and the nodes a conversion reuses
 * are kept per instance (readCachedConvertedNodes).
 */
export const readCachedSnapshotDoc = (
	snapshot: DocSnapshot,
	mapper: ObjectMapperRegistry,
): CanvasDoc => {
	if (snapshot.openedDoc !== null) {
		return snapshot.openedDoc;
	}
	if (snapshot.doc !== null) {
		return snapshot.doc;
	}
	const resolvedDoc = canvasToDoc(snapshot.source, mapper);
	snapshot.doc = resolvedDoc;
	return resolvedDoc;
};
