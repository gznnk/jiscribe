import type { RenderScope } from "../../rendering/layers/content/RenderScope";

/**
 * What a DOM snapshot (export) renders while it clones the live SVG: the whole
 * object tree (`"all"`), or exactly an isolated scope's objects, in place of the
 * viewport-culled set.
 */
export type SnapshotRenderScope = "all" | RenderScope;
