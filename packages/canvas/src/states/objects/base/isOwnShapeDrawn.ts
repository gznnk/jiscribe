import { drawsOwnShape } from "./drawsOwnShape";
import type { ObjectState } from "./ObjectState";

/**
 * Whether an object reached by the render walk draws its own shape: one that
 * has a shape of its own (drawsOwnShape) and is in the drawn set. A parent that
 * fails this still has its children walked.
 *
 * @param id - The object's id, looked up in `drawnObjectIds`
 * @param state - The object's state; a group or a `geometry: "none"` type is
 *   never drawn, whatever the set holds
 * @param drawnObjectIds - The drawn set (a RenderScope's `drawnIds`; see
 *   resolveRenderScope); `undefined` draws every object with a shape of its
 *   own
 */
export const isOwnShapeDrawn = (
	id: string,
	state: ObjectState,
	drawnObjectIds: ReadonlySet<string> | undefined,
): boolean =>
	drawsOwnShape(state) &&
	(drawnObjectIds === undefined || drawnObjectIds.has(id));
