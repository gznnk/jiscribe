import { walkParentChain } from "./walkParentChain";
import type { RenderScope } from "../../rendering/layers/content/RenderScope";
import type { ObjectState } from "../../states/objects/base/ObjectState";

/**
 * Builds the scope that draws exactly the given objects: they are drawn, and
 * the walk also enters every parent above them, so a parent drawing a shape of
 * its own (drawsOwnShape) that is not among them leaves that shape out.
 *
 * @param ids - IDs of the objects to draw, their descendants included (a
 *   descendant left out is not drawn); a missing one is kept in both sets and
 *   contributes no ancestor
 * @param objects - Flat object map
 * @returns `drawnIds` holding `ids` as given, and `walkedIds` holding them
 *   plus every parent above them
 */
export function buildIsolatedRenderScope(
	ids: Iterable<string>,
	objects: Record<string, ObjectState>,
): RenderScope {
	const drawnIds = new Set<string>(ids);
	const walkedIds = new Set<string>(drawnIds);
	for (const id of drawnIds) {
		for (const ancestorId of walkParentChain(id, objects)) {
			walkedIds.add(ancestorId);
		}
	}
	return { walkedIds, drawnIds };
}
