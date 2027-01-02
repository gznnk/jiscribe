import { getPathFromRoot } from "./getPathFromRoot";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { ParentState } from "../../../states/objects/base/ParentState";

/**
 * How many times more roots than ids to sort it takes before only the compared
 * roots are indexed. Set a little above where that starts to pay, which was
 * measured at two to three roots an id.
 */
const SPARSE_ROOT_INDEX_RATIO = 4;

/**
 * The index in `rootIds` of every root an id's path starts at, which are the
 * only roots the sort compares. With few ids among many roots, the walk over
 * `rootIds` stops at the last of them and writes no entry for the others, so
 * that sorting two shapes does not cost an entry per root of a large document.
 */
const indexComparedRoots = (
	ids: readonly string[],
	rootIds: readonly string[],
	getPath: (id: string) => string[],
): Map<string, number> => {
	if (ids.length * SPARSE_ROOT_INDEX_RATIO >= rootIds.length) {
		return new Map(rootIds.map((id, index) => [id, index]));
	}
	const comparedRootIds = new Set(ids.map((id) => getPath(id)[0]));
	const rootIndexes = new Map<string, number>();
	for (
		let index = 0;
		index < rootIds.length && rootIndexes.size < comparedRootIds.size;
		index++
	) {
		const rootId = rootIds[index];
		if (comparedRootIds.has(rootId)) {
			rootIndexes.set(rootId, index);
		}
	}
	return rootIndexes;
};

/**
 * Sorts an array of object IDs by their z-order on the canvas (back to front)
 * and returns the result.
 *
 * For each object it obtains the path from the root and compares indices level
 * by level starting from the front (root side), yielding the exact z-order on
 * the canvas.
 *
 * @param ids - The object IDs to sort; fewer than two are returned as they are,
 *   in a new array
 * @param objects - Map of all objects on the canvas
 * @param rootIds - The canvas's list of root IDs
 * @returns A new array of the object IDs sorted by z-order, back to front
 */
export function sortObjectIdsByZOrder(
	ids: readonly string[],
	objects: Record<string, ObjectState>,
	rootIds: string[],
): string[] {
	// Sorting fewer than two ids is the identity, and it is the ordinary case for
	// several callers: a single selection brought to front or sent to back, and a
	// hit test that lands on one shape.
	if (ids.length < 2) {
		return [...ids];
	}

	// To make indexOf over childIds O(1), build and cache a Map on demand during comparison
	const childIndexCache = new Map<string, Map<string, number>>();

	const getChildIndex = (parentId: string, childId: string): number => {
		let map = childIndexCache.get(parentId);
		if (!map) {
			const parent = objects[parentId] as ParentState;
			map = new Map(parent.childIds.map((id, i) => [id, i]));
			childIndexCache.set(parentId, map);
		}
		return map.get(childId) ?? -1;
	};

	// The path from root is referenced many times inside the comparator, so
	// compute and cache it once per ID to avoid recomputation and array
	// allocation on every comparison
	const pathCache = new Map<string, string[]>();
	const getPath = (id: string): string[] => {
		let path = pathCache.get(id);
		if (!path) {
			path = getPathFromRoot(id, objects);
			pathCache.set(id, path);
		}
		return path;
	};

	const rootIndexMap = indexComparedRoots(ids, rootIds, getPath);

	return [...ids].sort((idA, idB) => {
		const pathA = getPath(idA);
		const pathB = getPath(idB);
		const minPathLength = Math.min(pathA.length, pathB.length);

		for (let depthIndex = 0; depthIndex < minPathLength; depthIndex++) {
			const nodeIdA = pathA[depthIndex];
			const nodeIdB = pathB[depthIndex];

			if (nodeIdA !== nodeIdB) {
				if (depthIndex === 0) {
					return (
						(rootIndexMap.get(nodeIdA) ?? -1) -
						(rootIndexMap.get(nodeIdB) ?? -1)
					);
				}
				const commonParentId = pathA[depthIndex - 1];
				return (
					getChildIndex(commonParentId, nodeIdA) -
					getChildIndex(commonParentId, nodeIdB)
				);
			}
		}
		return pathA.length - pathB.length;
	});
}
