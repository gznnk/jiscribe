import type { ZoomRange } from "./zoom";
import { clampZoom } from "./zoom";
import type { Viewport } from "../../../rendering/Viewport";

/**
 * The viewport with a zoom outside the range brought to its nearer end about
 * the centre of the view, so what is in the middle stays there. The zoom is not
 * rounded.
 *
 * @param viewport - The view, in the space of the document `range` is for
 * @param range - The range of the document shown (readZoomRange)
 * @returns `viewport` itself when its zoom lies within the range
 */
export const clampViewportZoom = (
	viewport: Viewport,
	range: ZoomRange,
): Viewport => {
	const zoom = clampZoom(viewport.zoom, range);
	if (zoom === viewport.zoom) {
		return viewport;
	}
	const { minX, minY, width, height } = viewport;
	return {
		...viewport,
		minX: minX + width / (2 * viewport.zoom) - width / (2 * zoom),
		minY: minY + height / (2 * viewport.zoom) - height / (2 * zoom),
		zoom,
	};
};
