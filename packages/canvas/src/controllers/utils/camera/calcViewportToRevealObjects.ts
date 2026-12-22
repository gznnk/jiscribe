import type { BoundingBox } from "@jiscribe/geometry";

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
 * @param objects - The objects the ids are measured in
 * @param visualExtentRegistries - Measures each box as drawn (see
 *   calcObjectBoundingBox)
 * @param readWall - Answers the scroll wall (see calcViewportToRevealBox)
 * @returns The viewport to show; only `minX` / `minY` ever differ from
 *   `viewport`
 */
export const calcViewportToRevealObjects = (
	viewport: Viewport,
	ids: readonly string[],
	objects: Record<string, ObjectState>,
	visualExtentRegistries: VisualExtentRegistries,
	readWall: () => BoundingBox | null,
): Viewport => {
	const objectsBox = calcObjectsBoundingBox(
		ids,
		objects,
		visualExtentRegistries,
	);
	if (!objectsBox) {
		return viewport;
	}
	return calcViewportToRevealBox(viewport, objectsBox, readWall);
};
