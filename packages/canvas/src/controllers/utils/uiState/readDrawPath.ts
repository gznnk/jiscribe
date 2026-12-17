import type { CanvasControllerState, DrawPath } from "../../CanvasTypes";

/**
 * The vertices of the polyline or polygon being placed one at a time.
 *
 * @param state - The controller state; only `mode` is read
 * @returns null unless `mode` is `"draw"` and holds a path, which an armed tool
 *   does only once its first vertex is placed
 */
export const readDrawPath = (
	state: Pick<CanvasControllerState, "mode">,
): DrawPath | null =>
	state.mode.kind === "draw" ? (state.mode.path ?? null) : null;
