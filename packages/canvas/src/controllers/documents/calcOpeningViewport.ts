import type { ViewDoc } from "@jiscribe/doc";
import type { Dimensions } from "@jiscribe/geometry";

import type { Viewport } from "../../rendering/Viewport";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { calcFitViewport } from "../utils/camera/calcFitViewport";
import { calcInitialCameraFromView } from "../utils/camera/calcInitialCameraFromView";
import { ZOOM } from "../utils/camera/zoom";
import { calcContentBounds } from "../utils/extent/calcContentBounds";
import type { VisualExtentRegistries } from "../utils/extent/VisualExtentRegistries";

/** Screen px between the corner of the screen and the origin of an empty document. */
const EMPTY_DOCUMENT_INSET_PX = 48;

/**
 * Where an opened canvas is looked at from first: all of its content, but never
 * larger than life. A document declaring how it opens (`view.open`) is framed as it
 * says, up to the canvas's own zoom limit, as it would be opened alone.
 *
 * @param view - The opened document's `view`; undefined for one declaring none
 * @param objects - The opened document's objects
 * @param screenSize - Size of the screen it opens on, in screen px
 * @param registries - Per-canvas registries measuring what is drawn
 * @returns Zoom 1 with the origin just inside the top left corner when there is
 *   nothing to frame: no content, or a screen without an extent
 */
export const calcOpeningViewport = (
	view: ViewDoc | undefined,
	objects: Record<string, ObjectState>,
	{ width, height }: Dimensions,
	registries: VisualExtentRegistries,
): Viewport => {
	const emptyViewport: Viewport = {
		minX: -EMPTY_DOCUMENT_INSET_PX,
		minY: -EMPTY_DOCUMENT_INSET_PX,
		zoom: 1,
		width,
		height,
	};
	if (width <= 0 || height <= 0) {
		return emptyViewport;
	}
	if (view?.open !== undefined) {
		const bounds = calcContentBounds(objects, registries);
		const declaredCamera =
			bounds &&
			calcInitialCameraFromView(
				bounds,
				view.padding,
				view.open,
				{ width, height },
				{ min: ZOOM.MIN, max: ZOOM.MAX },
			);
		return declaredCamera
			? { ...declaredCamera, width, height }
			: emptyViewport;
	}
	return (
		calcFitViewport(objects, { width, height, maxZoom: 1 }, registries) ??
		emptyViewport
	);
};
