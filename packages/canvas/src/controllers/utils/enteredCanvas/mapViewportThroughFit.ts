import type { NestedCanvasFit } from "@jiscribe/doc";

import type { Viewport } from "../../../rendering/Viewport";
import { clampViewportZoom } from "../camera/clampViewportZoom";
import { OUTSIDE_ZOOM_RANGE } from "../camera/zoom";

/**
 * The viewport that shows, in a nested document's own space, what `viewport`
 * shows of it through its frame: every nested point stays where it was on
 * screen. Neither rounded nor limited to a zoom range, so
 * {@link mapViewportOutOfFrameUnclamped} undoes it.
 *
 * @param viewport - The view in the outer document's space
 * @param fit - How the frame draws its document; `scale` must be above 0
 */
export const mapViewportIntoFrame = (
	viewport: Viewport,
	fit: NestedCanvasFit,
): Viewport => ({
	...viewport,
	minX: (viewport.minX - fit.offsetX) / fit.scale,
	minY: (viewport.minY - fit.offsetY) / fit.scale,
	zoom: viewport.zoom * fit.scale,
});

/**
 * The inverse of {@link mapViewportIntoFrame}: the outer view under which the
 * frame shows its document where `viewport` has it. The zoom may lie outside
 * {@link OUTSIDE_ZOOM_RANGE}, so it is a view to draw with, or to map into another
 * frame, rather than one to put a person in ({@link mapViewportOutOfFrame}).
 *
 * @param viewport - The view in the nested document's space
 * @param fit - The fit the view was mapped in with
 */
export const mapViewportOutOfFrameUnclamped = (
	viewport: Viewport,
	fit: NestedCanvasFit,
): Viewport => ({
	...viewport,
	minX: viewport.minX * fit.scale + fit.offsetX,
	minY: viewport.minY * fit.scale + fit.offsetY,
	zoom: viewport.zoom / fit.scale,
});

/**
 * {@link mapViewportOutOfFrameUnclamped} within the zoom range of a document
 * edited from outside ({@link OUTSIDE_ZOOM_RANGE}, clampViewportZoom).
 *
 * @param viewport - The view in the nested document's space
 * @param fit - The fit the view was mapped in with
 */
export const mapViewportOutOfFrame = (
	viewport: Viewport,
	fit: NestedCanvasFit,
): Viewport =>
	clampViewportZoom(
		mapViewportOutOfFrameUnclamped(viewport, fit),
		OUTSIDE_ZOOM_RANGE,
	);
