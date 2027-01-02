import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import { GroupFeatures } from "../../model/objects/primitives/GroupDoc";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { readChildren } from "../../rules/tree/readChildren";
import { DocOperationError } from "../errors";

/** Where an object sits in the tree, so an op can splice or replace it. */
export type ObjectLocation = {
	object: ObjectRecord;
	/** The array holding it: `doc.root`, or a parent's `children`. */
	siblings: ObjectDoc[];
	/** Index within `siblings`; invalidated by any splice of that array. */
	index: number;
};

/**
 * Locate several ids in one walk of the tree, for an op that looks up many objects and
 * would otherwise walk the tree once per id.
 *
 * @param doc - Searched but not modified
 * @param wantedIds - Ids to look for; the walk stops as soon as every one is found.
 *   Undefined locates every object in the tree
 * @param definitions - Decides which objects hold children to descend into (readChildren)
 * @returns Each found id with its location; when an id is carried twice, the first in
 *   pre-order (an object before its children). An id no object carries has no entry. The
 *   indexes go stale once a `siblings` array is spliced, the object references do not
 */
export const locateObjects = (
	doc: CanvasDoc,
	wantedIds: ReadonlySet<string> | undefined,
	definitions: DocDefinitions,
): Map<string, ObjectLocation> => {
	const locations = new Map<string, ObjectLocation>();
	const isComplete = (): boolean =>
		wantedIds !== undefined && locations.size === wantedIds.size;
	const visit = (siblings: ObjectDoc[]): boolean => {
		for (let index = 0; index < siblings.length; index += 1) {
			const object = siblings[index];
			if (
				(wantedIds === undefined || wantedIds.has(object.id)) &&
				!locations.has(object.id)
			) {
				locations.set(object.id, {
					object: object as ObjectRecord,
					siblings,
					index,
				});
				if (isComplete()) {
					return true;
				}
			}
			if (visit(readChildren(object, definitions))) {
				return true;
			}
		}
		return false;
	};
	if (!isComplete()) {
		visit(doc.root);
	}
	return locations;
};

/**
 * Read one id out of what {@link locateObjects} found, failing when it found nothing.
 *
 * @param locatedObjects - A {@link locateObjects} result whose walk looked for `id`;
 *   an id it was not asked for reads as missing
 * @param id - Id to read
 * @returns The located object
 * @throws {@link DocOperationError} when no object carries the id
 */
export const requireLocatedObject = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	id: string,
): ObjectLocation => {
	const found = locatedObjects.get(id);
	if (found === undefined) {
		throw new DocOperationError(`object not found: ${id}`);
	}
	return found;
};

/**
 * Locate an object by id, recursing into the children of the objects holding them.
 *
 * @param doc - Searched but not modified
 * @param id - Id to look for; ids are unique across the whole root tree (ids.ts)
 * @param definitions - Decides which objects hold children to descend into (readChildren)
 * @returns The object with its parent array and index
 * @throws {@link DocOperationError} when no object carries the id
 */
export const requireObject = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): ObjectLocation =>
	requireLocatedObject(locateObjects(doc, new Set([id]), definitions), id);

/**
 * Locate every id in one walk of the tree, so a bulk op can reject a bad id before it
 * mutates anything.
 *
 * @param doc - Searched but not modified
 * @param ids - Ids to look for; duplicates yield duplicate entries
 * @param definitions - Decides which objects hold children to descend into (readChildren)
 * @returns The locations in the order the ids were given
 * @throws {@link DocOperationError} naming every id that was not found
 */
export const requireObjects = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): ObjectLocation[] => {
	const locations = locateObjects(doc, new Set(ids), definitions);
	const missingIds = ids.filter((id) => !locations.has(id));
	if (missingIds.length > 0) {
		throw new DocOperationError(`object not found: ${missingIds.join(", ")}`);
	}
	return ids.map((id) => locations.get(id) as ObjectLocation);
};

/** Read `id` as a group, failing when it is something else, with its children to hand. */
export const requireGroup = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): ObjectLocation & { children: ObjectDoc[] } => {
	const location = requireObject(doc, id, definitions);
	const { object } = location;
	if (object.type !== GroupFeatures.type || !Array.isArray(object.children)) {
		throw new DocOperationError(`${id} is "${object.type}", not a group`);
	}
	return { ...location, children: object.children as ObjectDoc[] };
};

/** How many objects one `splice` call is handed: well under what a call can carry. */
const SPLICE_CHUNK_SIZE = 10_000;

/**
 * Replace a run of a parent array in place, since the doc tree holds the array itself:
 * what `splice` does, except that `splice` takes each object put in as an argument and
 * throws once there are more of them than one call can carry, so they go in by chunks.
 *
 * @param siblings - `doc.root`, or a parent's `children`
 * @param start - Index the run starts at, 0 to `siblings.length`
 * @param deleteCount - How many objects from `start` on are taken out; 0 only inserts
 * @param replacements - What goes in there, in order; not `siblings` itself
 */
export const replaceSiblingRange = (
	siblings: ObjectDoc[],
	start: number,
	deleteCount: number,
	replacements: readonly ObjectDoc[],
): void => {
	siblings.splice(
		start,
		deleteCount,
		...replacements.slice(0, SPLICE_CHUNK_SIZE),
	);
	for (
		let chunkStart = SPLICE_CHUNK_SIZE;
		chunkStart < replacements.length;
		chunkStart += SPLICE_CHUNK_SIZE
	) {
		siblings.splice(
			start + chunkStart,
			0,
			...replacements.slice(chunkStart, chunkStart + SPLICE_CHUNK_SIZE),
		);
	}
};

/**
 * Walk every object in the tree, an object holding children visited before them.
 * `definitions` decides which objects hold children to descend into (readChildren).
 */
export const visitObjects = (
	siblings: readonly ObjectDoc[],
	visit: (object: ObjectRecord) => void,
	definitions: DocDefinitions,
): void => {
	for (const object of siblings as readonly ObjectRecord[]) {
		visit(object);
		visitObjects(readChildren(object, definitions), visit, definitions);
	}
};

/** Every object's id, in the order {@link visitObjects} walks the tree. */
export const listObjectIdsInTreeOrder = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): string[] => {
	const treeOrderIds: string[] = [];
	visitObjects(
		doc.root,
		({ id }) => {
			treeOrderIds.push(id);
		},
		definitions,
	);
	return treeOrderIds;
};

/** Add to `ids` the id of `object` and of all it holds (see {@link collectObjectIds}). */
const appendObjectIds = (object: ObjectDoc, ids: string[]): void => {
	ids.push(object.id);
	const children = (object as ObjectRecord).children;
	if (Array.isArray(children)) {
		for (const child of children as ObjectDoc[]) {
			appendObjectIds(child, ids);
		}
	}
};

/**
 * Ids of `object` and of every descendant reachable through `children`. Unlike
 * {@link readChildren} this goes inside an opaque object too, since a connector may be
 * attached to what it holds and has to go when it does.
 */
export const collectObjectIds = (object: ObjectDoc): string[] => {
	const ids: string[] = [];
	appendObjectIds(object, ids);
	return ids;
};

/**
 * The ids among `ids` that sit inside another of `ids`, by the tree readChildren
 * describes, so an op moving each id can leave them to the ancestor that carries them.
 *
 * @param doc - Searched but not modified
 * @param ids - Ids to look at; one the doc does not hold is never nested
 * @param definitions - Decides which objects hold children to descend into (readChildren)
 * @returns Each nested id with the outermost of `ids` it sits inside, in tree order
 */
export const findNestedIds = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): Map<string, string> => {
	const listedIds = new Set(ids);
	const listedAncestorByNestedId = new Map<string, string>();
	const visit = (
		siblings: readonly ObjectDoc[],
		listedAncestorId: string | undefined,
	): void => {
		for (const object of siblings) {
			const isListed = listedIds.has(object.id);
			if (isListed && listedAncestorId !== undefined) {
				listedAncestorByNestedId.set(object.id, listedAncestorId);
			}
			visit(
				readChildren(object, definitions),
				listedAncestorId ?? (isListed ? object.id : undefined),
			);
		}
	};
	visit(doc.root, undefined);
	return listedAncestorByNestedId;
};

/** Ids listed more than once, each named once, in the order they were first repeated. */
export const findRepeatedIds = (ids: readonly string[]): string[] => {
	const seenIds = new Set<string>();
	const repeatedIds = new Set<string>();
	for (const id of ids) {
		if (seenIds.has(id)) {
			repeatedIds.add(id);
		} else {
			seenIds.add(id);
		}
	}
	return [...repeatedIds];
};

/** Reject the ids the caller may not touch, with one message listing all of them. */
export const rejectIds = (
	ids: readonly string[],
	reason: string,
): void | never => {
	if (ids.length > 0) {
		throw new DocOperationError(`${ids.join(", ")}: ${reason}`);
	}
};
