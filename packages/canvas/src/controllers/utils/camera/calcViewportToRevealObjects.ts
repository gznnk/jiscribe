import type { ResolvedViewPadding } from "@jiscribe/doc";

import { calcViewportToRevealBox } from "./calcViewportToRevealBox";
import type { Viewport } from "../../../rendering/Viewport";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { calcObjectsBoundingBox } from "../extent/calcObjectBoundingBox";
import type { VisualExtentRegistries } from "../extent/VisualExtentRegistries";

/**
 * The viewport panned just far enough to show the given objects together, as
 * drawn: what Duplicate and a repeated Paste do with the copies they make (see
 * calcViewportToRevealBox for the margin, oversized sets and the scroll wall).
 *
 * @param viewport - The viewport to pan; returned as is (same reference) when
 *   nothing needs to move, when no id has an extent, or while it is unmeasured
 *   (either side 0 or less)
 * @param ids - The objects to show; ids missing from `objects` are skipped
 * @param objects - The objects the ids are measured in, which are also those
 *   the scroll wall is measured over
 * @param visualExtentRegistries - Measures each box as drawn (see
 *   calcObjectBoundingBox), the wall's content extent included
 * @param scrollWallPadding - The wall margin as resolveScrollWallPadding
 *   answers it, or null when panning is unrestricted
 * @returns The viewport to show; only `minX` / `minY` ever differ from
 *   `viewport`
 */
export const calcViewportToRevealObjects = (
	viewport: Viewport,
	ids: readonly string[],
	objects: Record<string, ObjectState>,
	visualExtentRegistries: VisualExtentRegistries,
	scrollWallPadding: ResolvedViewPadding | null,
): Viewport => {
	const objectsBox = calcObjectsBoundingBox(
		ids,
		objects,
		visualExtentRegistries,
	);
	if (!objectsBox) {
		return viewport;
	}
	return calcViewportToRevealBox(
		viewport,
		objectsBox,
		objects,
		visualExtentRegistries,
		scrollWallPadding,
	);
};
