/**
 * What ObjectsRenderer narrows its drawing to, as the two sets it walks and
 * draws: the objects on screen (viewport culling), or exactly an isolated
 * export's objects (buildIsolatedRenderScope). `walkedIds` always holds every
 * id in `drawnIds`.
 */
export type RenderScope = {
	/**
	 * Every id the walk enters: the ids drawn and every parent above them, since
	 * the walk skips a parent's whole subtree at the parent.
	 */
	walkedIds: ReadonlySet<string>;
	/**
	 * The ids among those walked that draw their own shape, so a parent drawing
	 * a shape of its own (drawsOwnShape) that is only above them leaves that
	 * shape out.
	 */
	drawnIds: ReadonlySet<string>;
};

/**
 * What a DOM snapshot (export) renders while it clones the live SVG: the whole
 * object tree (`"all"`), or exactly an isolated scope's objects, in place of the
 * viewport-culled set.
 */
export type SnapshotRenderScope = "all" | RenderScope;
