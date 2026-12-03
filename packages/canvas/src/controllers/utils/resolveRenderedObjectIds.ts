import type { SnapshotRenderScope } from "./SnapshotRenderScope";

/** What ObjectsRenderer narrows its drawing by: its `walkedObjectIds` and `drawnObjectIds`. */
export type RenderedObjectIds = {
	/** The ids the walk enters; undefined walks the full tree. */
	walkedObjectIds: ReadonlySet<string> | undefined;
	/** The ids drawn among those walked; undefined draws every one walked. */
	drawnObjectIds: ReadonlySet<string> | undefined;
};

/**
 * What ObjectsRenderer draws: the viewport-culled set, or what a running
 * snapshot asked for in its place.
 *
 * @param snapshotRenderScope - The running snapshot's scope, or null while none runs
 * @param culledObjectIds - The objects on screen (useVisibleObjectIds)
 * @returns Both sets as `culledObjectIds` itself while no snapshot runs, both
 *   undefined for an `"all"` snapshot (the full tree), and the scope's
 *   `walkedIds` and `drawnIds` for an isolated one
 */
export const resolveRenderedObjectIds = (
	snapshotRenderScope: SnapshotRenderScope | null,
	culledObjectIds: ReadonlySet<string>,
): RenderedObjectIds => {
	if (snapshotRenderScope === null) {
		return {
			walkedObjectIds: culledObjectIds,
			drawnObjectIds: culledObjectIds,
		};
	}
	if (snapshotRenderScope === "all") {
		return { walkedObjectIds: undefined, drawnObjectIds: undefined };
	}
	return {
		walkedObjectIds: snapshotRenderScope.walkedIds,
		drawnObjectIds: snapshotRenderScope.drawnIds,
	};
};
