import type { BoundingBox } from "@jiscribe/geometry";

import {
	calcCameraToRevealBox,
	CHANGE_REVEAL_PADDING,
} from "./calcCameraToRevealBox";
import { clampScrolledCamera } from "./clampScrolledCamera";
import { isSameCamera } from "./isSameCamera";
import type { Viewport } from "../../../rendering/Viewport";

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
 * @param readWall - Answers the scroll wall of the document as it stands after
 *   the edit (readScrollWall); asked only when the view has to move, since
 *   measuring walks every object
 * @returns The viewport to show; only `minX` / `minY` ever differ from
 *   `viewport`
 */
export const calcViewportToRevealBox = (
	viewport: Viewport,
	worldBox: BoundingBox,
	readWall: () => BoundingBox | null,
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
	const camera = clampScrolledCamera(
		{ ...viewport, ...revealCamera },
		viewport,
		readWall(),
	);
	if (isSameCamera(viewport, camera)) {
		return viewport;
	}
	return { ...viewport, minX: camera.minX, minY: camera.minY };
};
