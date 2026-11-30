import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ChildrenKind } from "../../model/objects/types/ObjectFeatures";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { DocOperationError } from "../errors";

/** Type table the tree walks read `features.children` from (the same table every op is given). */
type ChildrenDefinitions = ReadonlyMap<string, ObjectDocDefinition>;

/**
 * A doc object seen as a plain record. The doc-ops read and write fields that only
 * some types declare (`x`, `points`, `children`, …), so they work through this rather
 * than through the branded per-type docs.
 */
export type ObjectRecord = ObjectDoc & Record<string, unknown>;

/** Where an object sits in the tree, so an op can splice or replace it. */
export type ObjectLocation = {
	object: ObjectRecord;
	/** The array holding it: `doc.root`, or a parent's `children`. */
	siblings: ObjectDoc[];
	/** Index within `siblings`; invalidated by any splice of that array. */
	index: number;
	/** The parent whose `children` `siblings` is (a group, a flow); undefined at the root. */
	parent: ObjectRecord | undefined;
};

/**
 * The `features.children` an object's type declares, or undefined for a type holding
 * no objects and for one the definitions do not know.
 */
export const readChildrenKind = (
	object: ObjectDoc,
	definitions: ChildrenDefinitions,
): ChildrenKind | undefined => definitions.get(object.type)?.features.children;

/** Whether the object is a group (`features.children: "free"`). */
export const isGroupObject = (
	object: ObjectDoc,
	definitions: ChildrenDefinitions,
): boolean => readChildrenKind(object, definitions) === "free";

/** Whether the object is a flow (`features.children: "flow"`). */
export const isFlowObject = (
	object: ObjectDoc,
	definitions: ChildrenDefinitions,
): boolean => readChildrenKind(object, definitions) === "flow";

/**
 * The children of a parent (a type declaring `features.children`: group, flow), or
 * `[]` for any other object. Only a parent's are walked: an object of a type the
 * definitions do not know is held as it is (`OpaqueObjectDoc`), so a `children` array it
 * may carry is part of what it holds rather than objects of the doc — and a flow is such an
 * object to definitions that do not register it.
 */
export const readChildren = (
	object: ObjectDoc,
	definitions: ChildrenDefinitions,
): ObjectRecord[] => {
	const children = (object as ObjectRecord).children;
	return readChildrenKind(object, definitions) !== undefined &&
		Array.isArray(children)
		? (children as ObjectRecord[])
		: [];
};

/** Whether `location` is directly in a flow's `children`, which is what decides where it is drawn. */
export const isInFlow = (
	location: ObjectLocation,
	definitions: ChildrenDefinitions,
): boolean =>
	location.parent !== undefined && isFlowObject(location.parent, definitions);

/**
 * Locate several ids in one walk of the tree, for an op that looks up many objects and
 * would otherwise walk the tree once per id.
 *
 * @param doc - Searched but not modified
 * @param wantedIds - Ids to look for; the walk stops as soon as every one is found.
 *   Undefined locates every object in the tree
 * @param definitions - Type table deciding which objects are parents to walk into
 * @returns Each found id with its location; when an id is carried twice, the first in
 *   pre-order (a parent before its children). An id no object carries has no entry.
 *   The indexes go stale once a `siblings` array is spliced, the object references do not
 */
export const locateObjects = (
	doc: CanvasDoc,
	wantedIds: ReadonlySet<string> | undefined,
	definitions: ChildrenDefinitions,
): Map<string, ObjectLocation> => {
	const locations = new Map<string, ObjectLocation>();
	const isComplete = (): boolean =>
		wantedIds !== undefined && locations.size === wantedIds.size;
	const visit = (
		siblings: ObjectDoc[],
		parent: ObjectRecord | undefined,
	): boolean => {
		for (let index = 0; index < siblings.length; index += 1) {
			const object = siblings[index] as ObjectRecord;
			if (
				(wantedIds === undefined || wantedIds.has(object.id)) &&
				!locations.has(object.id)
			) {
				locations.set(object.id, { object, siblings, index, parent });
				if (isComplete()) {
					return true;
				}
			}
			if (visit(readChildren(object, definitions), object)) {
				return true;
			}
		}
		return false;
	};
	if (!isComplete()) {
		visit(doc.root, undefined);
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
 * Locate an object by id, recursing into parents' children.
 *
 * @param doc - Searched but not modified
 * @param id - Id to look for; ids are unique across the whole root tree (ids.ts)
 * @param definitions - Type table deciding which objects are parents to walk into
 * @returns The object with its parent array and index
 * @throws {@link DocOperationError} when no object carries the id
 */
export const requireObject = (
	doc: CanvasDoc,
	id: string,
	definitions: ChildrenDefinitions,
): ObjectLocation =>
	requireLocatedObject(locateObjects(doc, new Set([id]), definitions), id);

/**
 * Locate every id in one walk of the tree, so a bulk op can reject a bad id before it
 * mutates anything.
 *
 * @param doc - Searched but not modified
 * @param ids - Ids to look for; duplicates yield duplicate entries
 * @param definitions - Type table deciding which objects are parents to walk into
 * @returns The locations in the order the ids were given
 * @throws {@link DocOperationError} naming every id that was not found
 */
export const requireObjects = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: ChildrenDefinitions,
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
	definitions: ChildrenDefinitions,
): ObjectLocation & { children: ObjectDoc[] } => {
	const location = requireObject(doc, id, definitions);
	const { object } = location;
	if (!isGroupObject(object, definitions) || !Array.isArray(object.children)) {
		throw new DocOperationError(`${id} is "${object.type}", not a group`);
	}
	return { ...location, children: object.children as ObjectDoc[] };
};

/**
 * Walk every object in the tree, parents included; a parent is visited before its
 * children.
 *
 * @param siblings - Where the walk starts: `doc.root`, or a parent's `children`
 * @param visit - Called once per object, with the parent holding it (undefined for an
 *   object of `siblings` itself)
 * @param definitions - Type table deciding which objects are parents to walk into
 */
export const visitObjects = (
	siblings: readonly ObjectDoc[],
	visit: (object: ObjectRecord, parent: ObjectRecord | undefined) => void,
	definitions: ChildrenDefinitions,
	parent?: ObjectRecord,
): void => {
	for (const object of siblings as readonly ObjectRecord[]) {
		visit(object, parent);
		visitObjects(readChildren(object, definitions), visit, definitions, object);
	}
};

/** Every object's id, in the order {@link visitObjects} walks the tree. */
export const listObjectIdsInTreeOrder = (
	doc: CanvasDoc,
	definitions: ChildrenDefinitions,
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

/**
 * Ids of `object` and of every descendant reachable through `children`. Unlike
 * {@link readChildren} this goes inside an opaque object too, since a connector may be
 * attached to what it holds and has to go when it does.
 */
export const collectObjectIds = (object: ObjectDoc): string[] => {
	const ids = [object.id];
	const children = (object as ObjectRecord).children;
	if (Array.isArray(children)) {
		for (const child of children as ObjectDoc[]) {
			ids.push(...collectObjectIds(child));
		}
	}
	return ids;
};

/**
 * Remove every group left without children, which has no frame of its own to draw.
 * Children are visited before their parent, so a group emptied by losing its last
 * child group goes in the same pass. A flow is walked into for the groups it holds, and
 * stays however empty it is left.
 *
 * @param doc - Mutated in place
 * @param definitions - Type table deciding which objects are parents to walk into
 * @returns The ids removed, innermost first; empty when every group still holds something
 */
export const dropEmptyGroups = (
	doc: CanvasDoc,
	definitions: ChildrenDefinitions,
): string[] => {
	const droppedIds: string[] = [];
	const visit = (siblings: ObjectDoc[]): void => {
		// Back to front so a removal leaves the indexes still to visit untouched.
		for (let index = siblings.length - 1; index >= 0; index -= 1) {
			const children = readChildren(siblings[index], definitions);
			if (!isGroupObject(siblings[index], definitions)) {
				visit(children);
				continue;
			}
			visit(children);
			if (children.length === 0) {
				droppedIds.push(siblings[index].id);
				siblings.splice(index, 1);
			}
		}
	};
	visit(doc.root);
	return droppedIds;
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
