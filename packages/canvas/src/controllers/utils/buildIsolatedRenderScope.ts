import type { IsolatedRenderScope } from "./SnapshotRenderScope";
import { walkParentChain } from "./walkParentChain";
import type { ObjectState } from "../../states/objects/base/ObjectState";

/**
 * Builds the scope that draws exactly the given objects: they are drawn, and
 * every parent above them that is not among them is only passed through, so a
 * parent drawing a shape of its own (drawsOwnShape) leaves that shape out.
 *
 * @param ids - IDs of the objects to draw, their descendants included (a
 *   descendant left out is not drawn); missing ones are kept as they are and
 *   contribute no ancestor
 * @param objects - Flat object map
 */
export function buildIsolatedRenderScope(
	ids: Iterable<string>,
	objects: Record<string, ObjectState>,
): IsolatedRenderScope {
	const renderedIds = new Set<string>(ids);
	const passedThroughIds = new Set<string>();
	for (const id of [...renderedIds]) {
		for (const ancestorId of walkParentChain(id, objects)) {
			if (!renderedIds.has(ancestorId)) {
				passedThroughIds.add(ancestorId);
			}
		}
	}
	for (const ancestorId of passedThroughIds) {
		renderedIds.add(ancestorId);
	}
	return { renderedIds, passedThroughIds };
}
