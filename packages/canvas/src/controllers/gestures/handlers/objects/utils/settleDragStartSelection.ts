import { calcFrameKeyPoints, isTransformedFrame } from "@jiscribe/geometry";
import type { TransformedFrame } from "@jiscribe/geometry";

import { getGroupAncestors } from "./getAncestors";
import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../../../../selection/readers/createMultiSelectGroup";
import { determineClickSelection } from "../../../../selection/writers/determineClickSelection";
import { buildSelectedIdsWithDescendants } from "../../../../utils/buildSelectedIdsWithDescendants";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";

/**
 * Settles what an object dragStart moves, ahead of routing the drag: the grabbed
 * object is kept in the selection when it or a group above it already is, and is
 * selected as a click would select it otherwise. Writes the selection (its part
 * dropped), the multiSelectGroup and the start snapshot's multiSelectGroup,
 * keyPoints and selectedIdsWithDescendants every time, whether the selection
 * changed or not.
 *
 * @param canvasState - The state at the dragStart, its drag open
 * @param targetObject - The grabbed object as the start snapshot has it
 * @param event - The dragStart event; its modifiers decide the selection as on a click
 * @param registries - The per-canvas registry contract a new multiSelectGroup is built with
 */
export const settleDragStartSelection = (
	canvasState: CanvasControllerState,
	targetObject: ObjectState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const { id } = targetObject;
	const { mods } = event;

	// Determine the selection state
	const isCurrentlySelected = canvasState.selection.objectIds.includes(id);
	const ancestors = getGroupAncestors(canvasState, id);
	const isAncestorSelected = ancestors.some((ancestorId) =>
		canvasState.selection.objectIds.includes(ancestorId),
	);

	let selectedIds: readonly string[];
	let newMultiSelectGroup = canvasState.multiSelectGroup;
	// The multiSelectGroup and keyPoints updates to set on the drag's start snapshot
	let eventStartMultiSelectGroup =
		canvasState.drag?.startSnapshot.multiSelectGroup ?? null;
	let keyPoints = canvasState.drag?.startSnapshot.keyPoints ?? {};

	if (isCurrentlySelected || isAncestorSelected) {
		// Already selected: keep the current selection
		selectedIds = canvasState.selection.objectIds;
	} else {
		// Not selected: apply hierarchical selection logic
		const newSelection = determineClickSelection(
			targetObject,
			canvasState,
			mods,
		);
		selectedIds = newSelection ?? canvasState.selection.objectIds;

		// Create/update multiSelectGroup as the number of selected shapes increases
		const eventStartObjects =
			canvasState.drag?.startSnapshot.objects ?? canvasState.objects;
		newMultiSelectGroup =
			selectedIds.length > 1
				? createMultiSelectGroup(
						selectedIds,
						eventStartObjects,
						registries,
						canvasState.multiSelectGroup,
					)
				: null;
		eventStartMultiSelectGroup = newMultiSelectGroup;

		// Also add the keyPoints of the new multiSelectGroup
		if (newMultiSelectGroup && isTransformedFrame(newMultiSelectGroup)) {
			keyPoints = {
				...keyPoints,
				[newMultiSelectGroup.id]: calcFrameKeyPoints(
					newMultiSelectGroup as TransformedFrame,
				),
			};
		}
	}

	const { drag } = canvasState;
	return {
		...canvasState,
		// The picked part goes with the object selection that carried it.
		selection: { objectIds: selectedIds, part: null },
		multiSelectGroup: newMultiSelectGroup,
		// Re-cache the exclusion set with the selection finalized after dragStart
		// (refresh the snapshot if the selection changed from what it was when handleGesture was built)
		drag: drag && {
			...drag,
			startSnapshot: {
				...drag.startSnapshot,
				multiSelectGroup: eventStartMultiSelectGroup,
				keyPoints,
				selectedIdsWithDescendants: buildSelectedIdsWithDescendants(
					selectedIds,
					drag.startSnapshot.objects,
				),
			},
		},
	};
};
