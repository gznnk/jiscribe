import type { ResolvedViewPadding } from "@jiscribe/doc";
import type { BoundingBox } from "@jiscribe/geometry";

import {
	calcCameraToRevealBox,
	CHANGE_REVEAL_PADDING,
} from "./calcCameraToRevealBox";
import { calcScrollBounds } from "./calcScrollBounds";
import { clampScrolledCamera } from "./clampScrolledCamera";
import { isSameCamera } from "./isSameCamera";
import type { Viewport } from "../../../rendering/Viewport";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { VisualExtentRegistries } from "../extent/VisualExtentRegistries";

/**
 * The viewport panned just far enough to show a box an edit put off screen,
 * with CHANGE_REVEAL_PADDING around it. Zoom is never changed; a box too large
 * for the view at that zoom is left where it is on each axis it overflows while
 * part of it is on screen, and centred on that axis otherwise.
 *
 * The pan stops at the scroll wall the way a view scroll does
 * (clampScrolledCamera): the reveal margin gives way to the wall, while a view
 * already outside it is not pulled back.
 *
 * @param viewport - The viewport to pan; returned as is (same reference) when
 *   nothing needs to move, including while it is unmeasured (either side 0 or
 *   less)
 * @param worldBox - The box to show, in world coordinates
 * @param objects - The objects the scroll wall is measured over: those of the
 *   document as it stands after the edit
 * @param visualExtentRegistries - Measures the wall's content extent as drawn
 *   (see calcScrollBounds)
 * @param scrollWallPadding - The wall margin as resolveScrollWallPadding
 *   answers it for the document after the edit, or null when panning is
 *   unrestricted
 * @returns The viewport to show; only `minX` / `minY` ever differ from
 *   `viewport`
 */
export const calcViewportToRevealBox = (
	viewport: Viewport,
	worldBox: BoundingBox,
	objects: Record<string, ObjectState>,
	visualExtentRegistries: VisualExtentRegistries,
	scrollWallPadding: ResolvedViewPadding | null,
): Viewport => {
	const revealCamera = calcCameraToRevealBox(
		viewport,
		worldBox,
		CHANGE_REVEAL_PADDING,
		"centerUnlessVisible",
	);
	if (!revealCamera) {
		return viewport;
	}
	const camera =
		scrollWallPadding === null
			? revealCamera
			: clampScrolledCamera(
					{ ...viewport, ...revealCamera },
					viewport,
					calcScrollBounds(scrollWallPadding, objects, visualExtentRegistries),
				);
	if (isSameCamera(viewport, camera)) {
		return viewport;
	}
	return { ...viewport, minX: camera.minX, minY: camera.minY };
};
