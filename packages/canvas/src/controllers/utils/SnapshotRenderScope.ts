/**
 * What an isolated export draws (see buildIsolatedRenderScope): its objects, and
 * the parents above them, which the render gate lets through without drawing
 * their own shape.
 */
export type IsolatedRenderScope = {
	/**
	 * Every id the render gate (ObjectsRenderer's `renderedObjectIds`) lets
	 * through: the ids drawn and the parents above them, since the gate stops a
	 * parent's whole subtree at the parent.
	 */
	renderedIds: ReadonlySet<string>;
	/**
	 * The parents in `renderedIds` that are only there to reach what lies under
	 * them: none draws a shape of its own (ObjectsRenderer's `passedThroughIds`).
	 */
	passedThroughIds: ReadonlySet<string>;
};

/**
 * What a DOM snapshot (export) renders while it clones the live SVG: the whole
 * object tree (`"all"`), or exactly an isolated scope's objects, in place of the
 * viewport-culled set.
 */
export type SnapshotRenderScope = "all" | IsolatedRenderScope;
