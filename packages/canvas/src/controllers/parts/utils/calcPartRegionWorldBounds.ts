import type { BoundingBox } from "@jiscribe/geometry";

import type { ObjectPartPlacement } from "../../../rendering/objects/registry/ObjectPartKindRegistry";
import { calcTransformedRectBounds } from "../../utils/extent/calcTransformedRectBounds";

/**
 * World-space bounds of a placed part's box (ObjectPartKindRegistry.resolvePlacement).
 *
 * @param placement - The part's box and the transform it is drawn under
 * @returns The axis-aligned bounds in world coordinates; wider than the box for a rotated owner
 */
export const calcPartRegionWorldBounds = (
	placement: ObjectPartPlacement,
): BoundingBox =>
	calcTransformedRectBounds(placement.region, placement.transform);
