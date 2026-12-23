import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { DocSnapshotSource, EnteredCanvas } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { remeasureDocSourceIfStale } from "../remeasureDocSourceIfStale";

/**
 * The document around the canvas object being edited, as it stands once the
 * person is outside: `outer` measured under the current text measurement
 * generation, which nothing does while they are inside, and its frame object
 * holding the edits made in it.
 *
 * @param enteredCanvas - What the person is inside of; `outer` is not written to
 * @param committedFrame - The frame object as the present history entry has it
 *   (projectSnapshotOutside to install it, composeWholeFileSource to hold on to
 *   nothing)
 * @param registries - The content resizers the documents were mapped with
 * @returns The very `outer` when no box moved and `committedFrame` is the frame
 *   object it holds already
 */
export const composeOuterDocument = (
	{ frameId, outer, outerTextMeasurementGeneration }: EnteredCanvas,
	committedFrame: ObjectState,
	registries: Pick<ICanvasRegistries, "objectContentResizer">,
): DocSnapshotSource => {
	const measuredOuter = remeasureDocSourceIfStale(
		{
			source: outer,
			textMeasurementGeneration: outerTextMeasurementGeneration,
		},
		registries,
	);
	return committedFrame === measuredOuter.objects[frameId]
		? measuredOuter
		: {
				...measuredOuter,
				objects: { ...measuredOuter.objects, [frameId]: committedFrame },
			};
};
