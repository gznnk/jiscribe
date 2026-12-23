import type { NestedCanvasFit } from "@jiscribe/doc";

import type { Viewport } from "../../../rendering/Viewport";
import { ZOOM } from "../camera/zoom";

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
 * {@link ZOOM.MIN} … {@link ZOOM.MAX}, so it is a view to draw with rather than
 * one to put a person in ({@link mapViewportOutOfFrame}).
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
 * edited from outside: a zoom outside {@link ZOOM.MIN} … {@link ZOOM.MAX} once
 * mapped is brought to the nearer end about the centre of the view; it is not
 * rounded.
 *
 * @param viewport - The view in the nested document's space
 * @param fit - The fit the view was mapped in with
 */
export const mapViewportOutOfFrame = (
	viewport: Viewport,
	fit: NestedCanvasFit,
): Viewport => {
	const mapped = mapViewportOutOfFrameUnclamped(viewport, fit);
	const zoom = Math.max(ZOOM.MIN, Math.min(ZOOM.MAX, mapped.zoom));
	if (zoom === mapped.zoom) {
		return mapped;
	}
	const { width, height } = viewport;
	return {
		...mapped,
		minX: mapped.minX + width / (2 * mapped.zoom) - width / (2 * zoom),
		minY: mapped.minY + height / (2 * mapped.zoom) - height / (2 * zoom),
		zoom,
	};
};
