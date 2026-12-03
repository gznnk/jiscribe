import type { Point } from "@jiscribe/geometry";

import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import { isFlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ClipboardData } from "../../commands/selection/ClipboardData";
import { isPlaceableInFlow } from "../../commands/selection/ClipboardData";
import {
	computeDuplicateOffset,
	DUPLICATE_OFFSET,
	isLastDuplicateStillSelected,
} from "../../commands/selection/utils/computeDuplicateOffset";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../../selection/readers/createMultiSelectGroup";
import { getSelectionCenter } from "../../selection/readers/getSelectionCenter";
import { calcObjectsBoundingBox } from "../../utils/calcObjectBoundingBox";
import { calcVisibleWorldRect } from "../../utils/calcVisibleWorldRect";
import { cloneObjects } from "../../utils/cloneObjects";

/**
 * Decides where the clipboard set lands and which step the next paste should chain by.
 *
 * The center is taken from the clipboard's own objects rather than from the stored
 * `data.center`, which is untrusted input and need not match them.
 *
 * @returns `offset` is added to every cloned object's position; `step` is what gets
 *   recorded in lastDuplicate, which is the walk of a repeated paste rather than the
 *   possibly large jump a re-centering produced
 */
const computePastePlacement = (
	state: CanvasControllerState,
	data: ClipboardData,
): { offset: Point; step: Point } => {
	const topLevelObjectIds = data.rootIds.filter(
		(id) => data.objects[id]?.type !== "connector",
	);
	const clipboardBounds = calcObjectsBoundingBox(
		topLevelObjectIds,
		data.objects,
	);
	// Connector-only clipboard: nothing to place relative to the view.
	if (!clipboardBounds) {
		return { offset: DUPLICATE_OFFSET, step: DUPLICATE_OFFSET };
	}

	const clipboardCenter = {
		x: (clipboardBounds.left + clipboardBounds.right) / 2,
		y: (clipboardBounds.top + clipboardBounds.bottom) / 2,
	};

	// A repeated paste walks on from the copy it just made, so the source of the
	// walk is the selection, not the clipboard that never moves.
	const step = computeDuplicateOffset(state);
	const chainedCenter = isLastDuplicateStillSelected(state)
		? getSelectionCenter(state, state.selection.objectIds)
		: null;
	const offset: Point = chainedCenter
		? {
				x: chainedCenter.cx + step.x - clipboardCenter.x,
				y: chainedCenter.cy + step.y - clipboardCenter.y,
			}
		: step;

	const visibleRect = calcVisibleWorldRect(state.viewport);
	// An unmeasured container gives an empty rect; there is no view to fall back to yet.
	if (visibleRect.width <= 0 || visibleRect.height <= 0) {
		return { offset, step };
	}

	const center = {
		x: clipboardCenter.x + offset.x,
		y: clipboardCenter.y + offset.y,
	};
	const isCenterVisible =
		center.x >= visibleRect.x &&
		center.x <= visibleRect.x + visibleRect.width &&
		center.y >= visibleRect.y &&
		center.y <= visibleRect.y + visibleRect.height;
	if (isCenterVisible) {
		return { offset, step };
	}

	return {
		offset: {
			x: visibleRect.x + visibleRect.width / 2 - clipboardCenter.x,
			y: visibleRect.y + visibleRect.height / 2 - clipboardCenter.y,
		},
		// The walk restarts from the re-centered copy; carrying the jump over would
		// throw the next paste back out of the view.
		step: DUPLICATE_OFFSET,
	};
};

/** Where a paste is stacked in a flow: the flow, and the index of its child the pasted objects follow. */
type FlowPasteTarget = { flowId: string; afterIndex: number };

/**
 * The flow a paste is stacked into: the one whose direct children are the whole
 * selection, when the clipboard holds at least one object besides connectors and
 * every such top-level object may sit in a flow (isPlaceableInFlow); the
 * connectors go to the root regardless. The pasted objects follow the last
 * selected child. Null sends the paste to the root as usual.
 */
const resolveFlowPasteTarget = (
	state: CanvasControllerState,
	data: ClipboardData,
	registries: ICanvasRegistries,
): FlowPasteTarget | null => {
	const { objects } = state;
	const selectedIds = state.selection.objectIds;
	const flowId = objects[selectedIds[0]]?.parentId;
	const flow = flowId === undefined ? undefined : objects[flowId];
	if (
		!isFlowState(flow) ||
		!selectedIds.every((id) => objects[id]?.parentId === flow.id)
	) {
		return null;
	}
	const stackedRootIds = data.rootIds.filter(
		(id) => data.objects[id]?.type !== "connector",
	);
	if (
		stackedRootIds.length === 0 ||
		!stackedRootIds.every((id) =>
			isPlaceableInFlow(data.objects, id, registries.objectMapper),
		)
	) {
		return null;
	}
	const selectedSet = new Set(selectedIds);
	return {
		flowId: flow.id,
		afterIndex: flow.childIds.reduce(
			(lastIndex, childId, index) =>
				selectedSet.has(childId) ? index : lastIndex,
			-1,
		),
	};
};

/**
 * Pastes clipboard data by cloning its objects and selecting the pasted shapes,
 * bumping the commit version.
 *
 * Placement: the clipboard's own position plus DUPLICATE_OFFSET, or the middle of the
 * view when that would put the set's center off screen. A paste whose result is still
 * selected chains off it instead, so repeated pastes walk rather than stack.
 *
 * Into a flow when the selection is direct children of one flow alone and the
 * clipboard holds nothing a flow cannot stack (resolveFlowPasteTarget): the pasted
 * objects are stacked right after the last selected child, in the clipboard's
 * order, unshifted, so each keeps its x and the flow decides its y; the
 * connectors among them go to the root. Such a paste starts no chain.
 */
export const handlePaste = (
	state: CanvasControllerState,
	data: ClipboardData,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const flowTarget = resolveFlowPasteTarget(state, data, registries);
	const placement =
		flowTarget === null ? computePastePlacement(state, data) : null;

	// data.rootIds is a z-ordered top-level array mixing objects and connectors.
	// cloneObjects returns new IDs in the same order, so we can push them to the front (end of rootIds) as-is.
	const { newObjects, newTopLevelIds } = cloneObjects(
		data.rootIds,
		data.objects,
		placement?.offset ?? { x: 0, y: 0 },
		registries.objectBehavior,
	);

	// Re-stamp the features descriptor from this canvas's own registry. The
	// clipboard is untrusted external input, so a carried features must not be
	// trusted; re-stamping also restores the shared reference identity that a
	// JSON round trip breaks (see ObjectState.features).
	for (const [newId, newObj] of Object.entries(newObjects)) {
		newObjects[newId] = {
			...newObj,
			features: registries.objectMapper.getFeatures(newObj.type),
		};
	}

	const mergedObjects = { ...state.objects, ...newObjects };

	// Select only the copied shapes (a connector is only ever selected on its own, so exclude them).
	const newObjectIds = newTopLevelIds.filter(
		(id) => mergedObjects[id]?.type !== "connector",
	);

	let rootIds = [...state.rootIds, ...newTopLevelIds];
	if (flowTarget !== null) {
		const flow = mergedObjects[flowTarget.flowId] as FlowState;
		const childIds = [...flow.childIds];
		childIds.splice(flowTarget.afterIndex + 1, 0, ...newObjectIds);
		const stackedFlow: FlowState = { ...flow, childIds };
		mergedObjects[flow.id] = stackedFlow;
		for (const newId of newObjectIds) {
			mergedObjects[newId] = { ...mergedObjects[newId], parentId: flow.id };
		}
		const stackedIds = new Set(newObjectIds);
		rootIds = [
			...state.rootIds,
			...newTopLevelIds.filter((id) => !stackedIds.has(id)),
		];
	}

	const nextState: CanvasControllerState = {
		...state,
		objects: mergedObjects,
		rootIds,
		selection: { objectIds: newObjectIds, part: null },
		multiSelectGroup: createMultiSelectGroup(
			newObjectIds,
			mergedObjects,
			registries,
			null,
		),
		contextMenuPosition: null,
		commitVersion: state.commitVersion + 1,
	};

	// A pasted group's frame, which a foreign payload can carry zero-size or
	// missing (issue #35), is fitted by the settling (groupFrameSettleStep); the
	// center below reads no group frame (calcObjectBoundingBox walks the
	// children).
	//
	// Record the paste the same way DuplicateCommand records a duplicate, so the next
	// Ctrl+V (or Ctrl+D) chains off it.
	const pastedCenter = getSelectionCenter(nextState, newObjectIds);

	return {
		...nextState,
		lastDuplicate:
			placement !== null && pastedCenter
				? {
						newIds: newObjectIds,
						cx: pastedCenter.cx,
						cy: pastedCenter.cy,
						offset: placement.step,
					}
				: null,
	};
};
