import type { Point } from "@jiscribe/geometry";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isConnectorState } from "../../../states/objects/connector/ConnectorState";
import { isFlowState } from "../../../states/objects/primitives/flow/FlowState";
import { isGroupState } from "../../../states/objects/primitives/group/GroupState";
import {
	findParentFlow,
	isStackableInFlow,
	withChildIds,
} from "../../../states/utils/parentState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ClipboardData } from "../../commands/selection/ClipboardData";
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
import { updateGroupBoundsFromRoots } from "../../utils/updateGroupBoundsFromRoot";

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

/** Where a paste goes into a flow: the flow, and the index of its child the pasted objects follow. */
type FlowPasteTarget = { flowId: string; afterIndex: number };

/**
 * The flow a paste is stacked into: the one whose children are the whole
 * selection, when the flow can stack every top-level object the clipboard holds
 * (isStackableInFlow; the connectors among them go to the root regardless).
 * What those objects hold is not looked at, being stacked with them. The pasted
 * objects go right after the last selected child; null sends them to the root as
 * usual.
 */
const resolveFlowPasteTarget = (
	state: CanvasControllerState,
	data: ClipboardData,
): FlowPasteTarget | null => {
	const selectedIds = state.selection.objectIds;
	const flow = findParentFlow(state.objects, state.objects[selectedIds[0]]);
	if (
		flow === undefined ||
		!selectedIds.every((id) => state.objects[id]?.parentId === flow.id) ||
		data.rootIds.some((id) => {
			const object = data.objects[id];
			return !isConnectorState(object) && !isStackableInFlow(object);
		})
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
 * Into a flow when the selection is children of one flow alone and the clipboard
 * holds nothing a flow cannot stack (resolveFlowPasteTarget): the pasted objects
 * are stacked right after the last selected child, and the connectors among them
 * go to the root. Where they are placed then is the flow's to decide.
 */
export const handlePaste = (
	state: CanvasControllerState,
	data: ClipboardData,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	// Re-stamp the features descriptor from this canvas's own registry before
	// anything reads the objects: which of them hold children is read off it. The
	// clipboard is untrusted external input, so a carried features must not be
	// trusted; re-stamping also restores the shared reference identity that a
	// JSON round trip breaks (see ObjectState.features). The clones inherit it.
	const stampedObjects: Record<string, ObjectState> = {};
	for (const [id, object] of Object.entries(data.objects)) {
		stampedObjects[id] = {
			...object,
			features: registries.objectMapper.getFeatures(object.type),
		};
	}
	const stampedData: ClipboardData = { ...data, objects: stampedObjects };

	const { offset, step } = computePastePlacement(state, stampedData);

	// data.rootIds is a z-ordered top-level array mixing objects and connectors.
	// cloneObjects returns new IDs in the same order, so we can push them to the front (end of rootIds) as-is.
	const { newObjects, newTopLevelIds } = cloneObjects(
		stampedData.rootIds,
		stampedData.objects,
		offset,
		registries.objectBehavior,
	);

	const mergedObjects = { ...state.objects, ...newObjects };

	// Select only the copied shapes (a connector is only ever selected on its own, so exclude them).
	const newObjectIds = newTopLevelIds.filter(
		(id) => mergedObjects[id]?.type !== "connector",
	);

	const flowTarget = resolveFlowPasteTarget(state, stampedData);
	let rootIds = [...state.rootIds, ...newTopLevelIds];
	if (flowTarget !== null) {
		const flow = mergedObjects[flowTarget.flowId];
		if (isFlowState(flow)) {
			const childIds = [...flow.childIds];
			childIds.splice(flowTarget.afterIndex + 1, 0, ...newObjectIds);
			mergedObjects[flow.id] = withChildIds(flow, childIds);
			for (const newId of newObjectIds) {
				mergedObjects[newId] = { ...mergedObjects[newId], parentId: flow.id };
			}
			const stackedIds = new Set(newObjectIds);
			rootIds = [
				...state.rootIds,
				...newTopLevelIds.filter((id) => !stackedIds.has(id)),
			];
		}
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

	// Re-derive pasted group frames from their children. The clipboard is untrusted
	// external input and isValidGroupState deliberately does not require the frame
	// (it is a cached value), so a crafted/foreign payload can carry a zero-size or
	// missing frame. Deriving via calculateGroupOrientedBounds restores the
	// GroupState invariant (width/height >= MIN_GROUP_DIMENSION) — issue #35.
	// For clipboards produced by CopyCommand this is an idempotent no-op.
	const pastedGroupIds = newTopLevelIds.filter((newId) =>
		isGroupState(nextState.objects[newId]),
	);
	const pastedState = updateGroupBoundsFromRoots(nextState, pastedGroupIds);

	// Record the paste the same way DuplicateCommand records a duplicate, so the next
	// Ctrl+V (or Ctrl+D) chains off it.
	const pastedCenter = getSelectionCenter(pastedState, newObjectIds);

	return {
		...pastedState,
		lastDuplicate: pastedCenter
			? {
					newIds: newObjectIds,
					cx: pastedCenter.cx,
					cy: pastedCenter.cy,
					offset: step,
				}
			: null,
	};
};
