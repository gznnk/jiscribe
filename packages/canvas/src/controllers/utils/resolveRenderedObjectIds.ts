import type { SnapshotRenderScope } from "./SnapshotRenderScope";

/** What ObjectsRenderer is handed to draw: its `renderedObjectIds` and `passedThroughIds`. */
export type RenderedObjects = {
	/** The render gate; undefined renders the full tree. */
	renderedObjectIds: ReadonlySet<string> | undefined;
	/** The parents the gate lets through without their own shape; undefined for none. */
	passedThroughIds: ReadonlySet<string> | undefined;
};

/**
 * What ObjectsRenderer draws: the viewport-culled set, or what a running
 * snapshot asked for in its place.
 *
 * @param snapshotRenderScope - The running snapshot's scope, or null while none runs
 * @param culledObjectIds - The objects on screen (useVisibleObjectIds)
 * @returns No gate for an `"all"` snapshot, which renders the full tree; a
 *   parent is passed through only under an isolated snapshot's scope
 */
export const resolveRenderedObjectIds = (
	snapshotRenderScope: SnapshotRenderScope | null,
	culledObjectIds: ReadonlySet<string>,
): RenderedObjects => {
	if (snapshotRenderScope === null) {
		return { renderedObjectIds: culledObjectIds, passedThroughIds: undefined };
	}
	if (snapshotRenderScope === "all") {
		return { renderedObjectIds: undefined, passedThroughIds: undefined };
	}
	return {
		renderedObjectIds: snapshotRenderScope.renderedIds,
		passedThroughIds: snapshotRenderScope.passedThroughIds,
	};
};
