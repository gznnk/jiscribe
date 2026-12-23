import { readTextMeasurementGeneration } from "@jiscribe/doc";

import { remeasureObjects } from "./remeasureObjects";
import type { DocSnapshotSource, MeasuredDocSource } from "../CanvasTypes";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";

/**
 * The document as it measures now: when it was measured under an older text
 * measurement generation (a web font face arrived since), its objects are
 * measured again (remeasureObjects).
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
	const objects = remeasureObjects(source.objects, registries);
	return objects === source.objects ? source : { ...source, objects };
};
