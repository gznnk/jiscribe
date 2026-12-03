/**
 * What an isolated export draws (see buildIsolatedRenderScope), as the two sets
 * ObjectsRenderer narrows by.
 */
export type IsolatedRenderScope = {
	/**
	 * Every id the walk enters (ObjectsRenderer's `walkedObjectIds`): the ids
	 * drawn and every parent above them, since the walk skips a parent's whole
	 * subtree at the parent. Holds every id in `drawnIds`.
	 */
	walkedIds: ReadonlySet<string>;
	/**
	 * The ids drawn (ObjectsRenderer's `drawnObjectIds`): exactly the export's
	 * objects, so a parent drawing a shape of its own (drawsOwnShape) that is
	 * only above them leaves that shape out.
	 */
	drawnIds: ReadonlySet<string>;
};

/**
 * What a DOM snapshot (export) renders while it clones the live SVG: the whole
 * object tree (`"all"`), or exactly an isolated scope's objects, in place of the
 * viewport-culled set.
 */
export type SnapshotRenderScope = "all" | IsolatedRenderScope;
