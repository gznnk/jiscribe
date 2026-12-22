import type { ZoomRange } from "./zoom";
import { OUTSIDE_ZOOM_RANGE, ZOOM } from "./zoom";
import type { CanvasControllerState } from "../../CanvasTypes";

/**
 * How far the document being edited may be zoomed. Inside a canvas object the
 * factors are the nested document's own, and the lower end is where the outer
 * document shows at {@link ZOOM.MIN}: going in takes away no zooming out.
 *
 * @param state - Only where the person is matters
 * @returns The same reference every time while outside
 */
export const readZoomRange = ({
	enteredCanvas,
}: Pick<CanvasControllerState, "enteredCanvas">): ZoomRange => {
	const scale = enteredCanvas?.fit.scale;
	return scale === undefined
		? OUTSIDE_ZOOM_RANGE
		: { min: ZOOM.MIN * scale, max: ZOOM.MAX, scale };
};
