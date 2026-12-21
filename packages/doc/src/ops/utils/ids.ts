import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { NestedCanvasFeatures } from "../../model/objects/primitives/NestedCanvasDoc";

/**
 * Hands out a `${prefix}-N` id, N being the lowest number free in the file — its nested
 * canvases' documents included — and among the ids this allocator has already handed
 * out or reserved.
 */
export type AllocateId = (prefix: string) => string;

/**
 * An {@link AllocateId} that can also be told of ids taken outside the document it
 * was created from.
 */
export type IdAllocator = AllocateId & {
	/**
	 * Counts ids as used from now on, so the allocator never hands one of them
	 * out: the ids of objects an op is about to store that the document did not
	 * hold when the allocator read it (a nested canvas's document supplied whole).
	 *
	 * @param ids - Ids of any form, a `${prefix}-N` one or not; one already used is
	 *   passed over
	 */
	reserveIds: (ids: Iterable<string>) => void;
	/**
	 * Every id counted as used so far: the file's, the ones handed out and the ones
	 * reserved. A live view, not a copy: it grows with each id handed out or reserved.
	 */
	usedIds: ReadonlySet<string>;
};

/**
 * Start allocating ids for one op, the document's ids being collected once, here.
 *
 * Every id handed out counts as used from then on, so a batch staging several objects
 * before pushing any never repeats one. The scan for each prefix resumes where the last
 * one stopped, which finds the same id a scan from 1 would, as used ids only ever grow.
 *
 * The ids inside each nested canvas's document count as used too, ids being unique
 * across the whole file: an id handed out for one document never collides with
 * another's. A nested document is told by its shape alone, needing no type table:
 * an object of type `"canvas"` whose `doc` is an object with a `root` array.
 *
 * @param doc - The file's own document, read once, now; an object pushed to it
 *   afterwards is invisible to the allocator, so use a fresh one per op
 */
export const createIdAllocator = (doc: CanvasDoc): IdAllocator => {
	const usedIds = collectIds(doc.root);
	const nextIndexByPrefix = new Map<string, number>();
	const allocateId: AllocateId = (prefix) => {
		let index = nextIndexByPrefix.get(prefix) ?? 1;
		while (usedIds.has(`${prefix}-${index}`)) {
			index += 1;
		}
		const allocatedId = `${prefix}-${index}`;
		usedIds.add(allocatedId);
		nextIndexByPrefix.set(prefix, index + 1);
		return allocatedId;
	};
	return Object.assign(allocateId, {
		usedIds,
		reserveIds: (ids: Iterable<string>): void => {
			for (const id of ids) {
				usedIds.add(id);
			}
		},
	});
};

/** The nested document an object holds, told by shape alone (see createIdAllocator). */
const readNestedRoot = (object: Record<string, unknown>): unknown[] | null => {
	if (object.type !== NestedCanvasFeatures.type) {
		return null;
	}
	const nestedDoc = object.doc;
	if (
		typeof nestedDoc !== "object" ||
		nestedDoc === null ||
		!Array.isArray((nestedDoc as { root?: unknown }).root)
	) {
		return null;
	}
	return (nestedDoc as { root: unknown[] }).root;
};

/** Collect existing ids, recursing through group children and nested canvases' documents. */
const collectIds = (objects: ObjectDoc[]): Set<string> => {
	const ids = new Set<string>();
	const visitAll = (entries: readonly unknown[]): void => {
		for (const entry of entries) {
			if (typeof entry === "object" && entry !== null) {
				visit(entry as Record<string, unknown>);
			}
		}
	};
	const visit = (object: Record<string, unknown>): void => {
		if (typeof object.id === "string") {
			ids.add(object.id);
		}
		if (Array.isArray(object.children)) {
			visitAll(object.children);
		}
		const nestedRoot = readNestedRoot(object);
		if (nestedRoot !== null) {
			visitAll(nestedRoot);
		}
	};
	visitAll(objects);
	return ids;
};
