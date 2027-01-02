import { readDrawPath } from "./readDrawPath";
import type { CanvasControllerState } from "../../CanvasTypes";

/**
 * Whether a polyline or polygon is being placed one vertex at a time: an armed
 * tool whose first vertex is down (readDrawPath). False for a tool that is only
 * armed.
 *
 * @param state - The controller state; only `mode` is read
 */
export const isDrawingPath = (
	state: Pick<CanvasControllerState, "mode">,
): boolean => readDrawPath(state) !== null;
