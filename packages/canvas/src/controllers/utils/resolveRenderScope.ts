import type { SnapshotRenderScope } from "./SnapshotRenderScope";
import type { RenderScope } from "../../rendering/layers/content/RenderScope";

/**
 * What ObjectsRenderer draws: the viewport-culled scope, or what a running
 * snapshot asked for in its place. Builds no new object, so ObjectsRenderer's
 * memo holds while neither input changes.
 *
 * @param snapshotRenderScope - The running snapshot's scope, or null while none runs
 * @param culledRenderScope - The objects on screen (useVisibleObjectIds), as
 *   one stable scope
 * @returns `culledRenderScope` itself while no snapshot runs, undefined for an
 *   `"all"` snapshot (the full tree), and the snapshot's own scope for an
 *   isolated one
 */
export const resolveRenderScope = (
	snapshotRenderScope: SnapshotRenderScope | null,
	culledRenderScope: RenderScope,
): RenderScope | undefined => {
	if (snapshotRenderScope === null) {
		return culledRenderScope;
	}
	if (snapshotRenderScope === "all") {
		return undefined;
	}
	return snapshotRenderScope;
};
