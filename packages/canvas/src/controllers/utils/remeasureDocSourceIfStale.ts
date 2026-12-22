import { readTextMeasurementGeneration } from "@jiscribe/doc";

import { fitGroupFrames } from "./fitGroupFrames";
import { reconcileObjectContentSizes } from "./reconcileObjectContentSizes";
import type { DocSnapshotSource, MeasuredDocSource } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/**
 * The document as it measures now: when it was measured under an older text
 * measurement generation (a web font face arrived since), its content-sized
 * boxes are measured again and the frames of the groups above the ones that
 * moved are fitted, as REMEASURE_TEXT does for the live state.
 *
 * @param measuredSource - The document and the generation its boxes stand for
 * @param registries - The content resizers; the ones the document was mapped with
 * @returns The very `source` when its generation is current or no box moved;
 *   otherwise a copy in which only the objects that moved are new
 */
export const remeasureDocSourceIfStale = (
	{ source, textMeasurementGeneration }: MeasuredDocSource,
	registries: Pick<ICanvasRegistries, "objectContentResizer">,
): DocSnapshotSource => {
	if (textMeasurementGeneration === readTextMeasurementGeneration()) {
		return source;
	}
	const measurable = { objects: source.objects, drag: null };
	const { objects } = fitGroupFrames(
		reconcileObjectContentSizes(
			measurable,
			measurable,
			registries.objectContentResizer,
			true,
		),
		source.objects,
	);
	return objects === source.objects ? source : { ...source, objects };
};
