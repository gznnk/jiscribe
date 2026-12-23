import type { Point } from "@jiscribe/geometry";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { NestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";
import type {
	CanvasControllerState,
	DocSnapshotSource,
} from "../../../CanvasTypes";
import { removeObjectsFromDocument } from "../../../commands/selection/utils/removeObjectsFromDocument";
import { measureNestedCanvas } from "../../../history/measureNestedCanvas";
import { replaceNestedDocument } from "../../../history/replaceNestedDocument";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import type { SelectionSubset } from "../../../selection/readers/collectSelectionSubset";
import { collectSelectionSubset } from "../../../selection/readers/collectSelectionSubset";
import { commitEdit } from "../../../utils/commitEdit";
import { mapPointBetweenFrames } from "../../../utils/enteredCanvas/mapPointBetweenFrames";
import { translateTopLevelObjects } from "../../../utils/move/translateTopLevelObjects";
import { remeasureObjects } from "../../../utils/remeasureObjects";
import { getTopLevelSelectedIds } from "../../../utils/tree/getTopLevelSelectedIds";
import { EMPTY_SELECTION } from "../../../utils/uiState/emptySelection";
import type { CanvasEvent } from "../../registry/GestureHandlerTypes";

/**
 * A document with a subset of another one's objects in front of everything it
 * holds, under the ids they had.
 *
 * The objects are measured here, whatever they were measured under: the start of
 * a drag can hold boxes older than a face that landed since, or than a text
 * committed at dragStart, and no settling runs on the document they go into.
 */
const insertSubset = (
	source: DocSnapshotSource,
	{ objectIds, rootIds }: SelectionSubset,
	srcObjects: Record<string, ObjectState>,
	offset: Point,
	registries: ICanvasRegistries,
): DocSnapshotSource => {
	const insertedObjects: Record<string, ObjectState> = {};
	for (const id of objectIds) {
		insertedObjects[id] = srcObjects[id];
	}
	// A child taken out of its group stands on its own.
	for (const id of rootIds) {
		insertedObjects[id] = { ...insertedObjects[id], parentId: undefined };
	}
	translateTopLevelObjects(
		rootIds,
		insertedObjects,
		offset,
		registries.objectBehavior,
	);
	return {
		...source,
		objects: {
			...source.objects,
			...remeasureObjects(insertedObjects, registries),
		},
		rootIds: [...source.rootIds, ...rootIds],
	};
};

/**
 * Ends a move drag inside a canvas object over another one: what Copy takes of
 * the selection (collectSelectionSubset) leaves the document being edited and
 * goes into that one's, the point that was grabbed staying under the pointer.
 * One edit of the whole file, committed inside the canvas object the drag was in;
 * the person then follows the shapes (`pendingScopeChange`, switchCanvas).
 *
 * Worked out from the start of the drag, never from its last frame: a connector
 * left behind ends where it was drawn before the drag, and the shapes move by
 * the offset between the two spaces alone. After an Alt drag the copies are what
 * goes, and the document they were made in is put back as it was, by reference
 * (`stateBeforeCopies`): taking them out again would leave the group they were
 * made in rewritten, and the settling would then dissolve one that held a single
 * member before (groupStructureSettleStep). As on discardUnmovedAltDragCopies,
 * that drops a text edit the dragStart itself committed.
 *
 * @param state - The state the release's frame left, its move drag open inside a
 *   canvas object, with at least one shape selected
 * @param event - The dragEnd; `start` is where the pointer was pressed and `last`
 *   where it was released, both in the space of the document being edited
 * @param frameId - The canvas object to drop into (findDropFrameId)
 * @param registries - The canvas's registries both documents are read with
 */
export const dropSelectionIntoFrame = (
	state: CanvasControllerState,
	event: CanvasEvent,
	frameId: string,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const { drag, enteredCanvas, rootIds } = state;
	if (drag?.kind !== "move" || enteredCanvas === null) {
		return state;
	}
	const { objects } = drag.startSnapshot;
	// A host can select a group along with its own child.
	const selectedIds = getTopLevelSelectedIds(
		state.selection.objectIds,
		objects,
	);
	const droppedSubset = collectSelectionSubset(selectedIds, objects, rootIds);

	const { source, contentBox, fit } = measureNestedCanvas(
		enteredCanvas.outer.objects[frameId] as NestedCanvasState,
		registries,
	);
	const { start, last } = event;
	const dropPoint = mapPointBetweenFrames(last, enteredCanvas.fit, fit);
	const droppedIntoSource = insertSubset(
		source,
		droppedSubset,
		objects,
		{
			x: dropPoint.x - start.x,
			y: dropPoint.y - start.y,
		},
		registries,
	);
	const remainingDocument =
		drag.stateBeforeCopies === undefined
			? removeObjectsFromDocument(
					{ objects, rootIds },
					droppedSubset.objectIds,
					registries,
				)
			: {
					objects: drag.objectsBeforeDrag,
					rootIds: drag.stateBeforeCopies.rootIds,
				};

	return commitEdit({
		...state,
		...remainingDocument,
		selection: EMPTY_SELECTION,
		multiSelectGroup: null,
		enteredCanvas: {
			...enteredCanvas,
			outer: replaceNestedDocument(
				enteredCanvas.outer,
				frameId,
				droppedIntoSource,
				registries,
			),
		},
		// The fit from before the drop: taken from what the frame holds now, it
		// would rescale the document under the pointer.
		pendingScopeChange: {
			kind: "switch",
			frameId,
			fit,
			contentBox,
			selectedIds,
		},
	});
};
