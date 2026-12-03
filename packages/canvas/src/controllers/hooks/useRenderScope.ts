import { useMemo } from "react";

import type { RenderScope } from "../../rendering/layers/content/RenderScope";
import type { SnapshotRenderScope } from "../utils/SnapshotRenderScope";

/**
 * Decides what ObjectsRenderer draws: the objects on screen, or what a running
 * snapshot asked for in their place (useSnapshotRenderScope holds that). The
 * scope handed back is the same object for as long as both arguments are, which
 * is what keeps ObjectsRenderer's memo.
 *
 * @param snapshotRenderScope - The running snapshot's scope, or null while none runs
 * @param culledObjectIds - The objects on screen (useVisibleObjectIds), which
 *   keeps the same set while its members hold; ignored while a snapshot runs
 * @returns A scope walking and drawing `culledObjectIds` while no snapshot
 *   runs, undefined for an `"all"` snapshot (the full tree), and the snapshot's
 *   own scope for an isolated one
 */
export const useRenderScope = (
	snapshotRenderScope: SnapshotRenderScope | null,
	culledObjectIds: ReadonlySet<string>,
): RenderScope | undefined =>
	useMemo(() => {
		if (snapshotRenderScope === null) {
			return { walkedIds: culledObjectIds, drawnIds: culledObjectIds };
		}
		if (snapshotRenderScope === "all") {
			return undefined;
		}
		return snapshotRenderScope;
	}, [snapshotRenderScope, culledObjectIds]);
