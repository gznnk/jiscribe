import { calcFrameKeyPoints, isTransformedFrame } from "@jiscribe/geometry";
import type { TransformedFrame } from "@jiscribe/geometry";

import type { CanvasControllerState } from "../../../CanvasTypes";
import { insertSelectionDuplicates } from "../../../commands/selection/utils/insertSelectionDuplicates";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../../../selection/readers/createMultiSelectGroup";
import { buildSelectedIdsWithDescendants } from "../../../utils/tree/buildSelectedIdsWithDescendants";
import type { CanvasEvent } from "../../registry/GestureHandlerTypes";

/**
 * At the dragStart of a move, when Alt is held, copies the selection the drag
 * is about to move and hands the drag the copies instead, so the originals stay
 * where they are. What is copied and where the copies go is Duplicate's
 * (insertSelectionDuplicates); the copies start exactly over their sources and
 * become the selection.
 *
 * Decided by this event's Alt alone (the modifiers at the moment the pointer
 * crossed the drag threshold), so the frames after it neither start nor undo
 * a copy. A touch drag never copies.
 *
 * The copies are written into `startSnapshot.objects` and `objects` as one
 * Record, since every frame is rebuilt from the former and the release settles
 * group frames against it (groupFrameSettleStep). Nothing is committed here:
 * the dragEnd commits the copy and the move as one edit.
 *
 * Snap candidates are left as they were frozen: the originals stay in them, and
 * the copies, absent from them, are what the drag excludes. The copies' keyPoints
 * and bboxes are their sources', the geometry being the same at dragStart.
 *
 * @param state - The state after the drag has been claimed as a move and its
 *   selection settled (claimDrag), before its first frame; returned as is when
 *   no drag is open
 * @param event - The dragStart event; only `mods.alt` and `pointerType` are read
 * @param registries - The canvas's registries, through which the copies are
 *   translated and the multi-select group is measured
 */
export const duplicateSelectionOnAltDrag = (
	state: CanvasControllerState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const { drag } = state;
	if (drag === null || !event.mods.alt || event.pointerType === "touch") {
		return state;
	}
	const { startSnapshot } = drag;

	const { objects, rootIds, newObjectIds, idRemap } = insertSelectionDuplicates(
		state.selection.objectIds,
		startSnapshot.objects,
		state.rootIds,
		{ x: 0, y: 0 },
		registries.objectBehavior,
	);

	const multiSelectGroup = createMultiSelectGroup(
		newObjectIds,
		objects,
		registries,
		state.multiSelectGroup,
	);

	const keyPoints = { ...startSnapshot.keyPoints };
	const bboxes = { ...startSnapshot.bboxes };
	for (const [srcId, clonedId] of idRemap) {
		const srcKeyPoints = startSnapshot.keyPoints[srcId];
		if (srcKeyPoints) {
			keyPoints[clonedId] = srcKeyPoints;
		}
		const srcBBox = startSnapshot.bboxes[srcId];
		if (srcBBox) {
			bboxes[clonedId] = srcBBox;
		}
	}
	if (multiSelectGroup && isTransformedFrame(multiSelectGroup)) {
		keyPoints[multiSelectGroup.id] = calcFrameKeyPoints(
			multiSelectGroup as TransformedFrame,
		);
	}

	return {
		...state,
		objects,
		rootIds,
		selection: { objectIds: newObjectIds, part: null },
		multiSelectGroup,
		drag: {
			...drag,
			startSnapshot: {
				...startSnapshot,
				objects,
				keyPoints,
				bboxes,
				selectedIds: newObjectIds,
				selectedIdsWithDescendants: buildSelectedIdsWithDescendants(
					newObjectIds,
					objects,
				),
				multiSelectGroup,
			},
		},
	};
};
