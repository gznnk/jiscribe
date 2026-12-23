import { fitGroupFrames } from "./fitGroupFrames";
import { reconcileObjectContentSizes } from "./reconcileObjectContentSizes";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/**
 * Measures every content-sized box again, whatever generation it was measured
 * under, and fits the frames of the groups above the ones that moved, as
 * REMEASURE_TEXT does for the live state.
 *
 * @param objects - Whole object trees: every parent named by a `parentId` in it
 * @param registries - The content resizers; the ones the objects were mapped with
 * @returns The very `objects` when no box moved; otherwise a copy in which only
 *   the objects that moved are new
 */
export const remeasureObjects = (
	objects: Record<string, ObjectState>,
	registries: Pick<ICanvasRegistries, "objectContentResizer">,
): Record<string, ObjectState> => {
	const measurable = { objects, drag: null };
	return fitGroupFrames(
		reconcileObjectContentSizes(
			measurable,
			measurable,
			registries.objectContentResizer,
			true,
		),
		objects,
	).objects;
};
