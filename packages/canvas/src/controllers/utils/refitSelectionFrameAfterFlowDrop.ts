import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../CanvasTypes";
import type { ConnectorRouteRegistries } from "./VisualExtentRegistries";
import { createMultiSelectGroup } from "../selection/readers/createMultiSelectGroup";

/**
 * Whether the release of a move drag put an object of the selection into a flow,
 * out of one or to another place in one: a parent changed, or the flow now holding
 * one stacks other children than it did.
 */
const isRestackedByDrop = (
	result: CanvasControllerState,
	previousState: CanvasControllerState,
): boolean => {
	const { drag } = previousState;
	if (drag?.kind !== "move" || result.drag !== null) {
		return false;
	}
	const startObjects = drag.startSnapshot.objects;
	return result.selection.objectIds.some((id) => {
		const parentId = result.objects[id]?.parentId;
		if (parentId !== startObjects[id]?.parentId) {
			return true;
		}
		const parent =
			parentId === undefined ? undefined : result.objects[parentId];
		return (
			isFlowState(parent) &&
			parentId !== undefined &&
			parent.childIds !==
				(startObjects[parentId] as typeof parent | undefined)?.childIds
		);
	});
};

/**
 * Fits the multi-selection's frame to where the flows put its objects once a move
 * drag's release took them into a flow, out of one or to another place in one: the
 * frame the drag carried along stands where the pointer let go, and the settling
 * that ran after the handler moved the objects again. Only on that release — a
 * resize or rotation builds every frame from the frame it started with, so a frame
 * refitted in their middle would make the handles jump.
 *
 * @param result - The transition's settled result
 * @param previousState - The state it started from, whose `drag` says a move drag has just been released
 * @param registries - What createMultiSelectGroup measures the objects with
 * @returns `result` itself unless such a release restacked a multi-selection; otherwise it with the frame rebuilt, the previous frame's lock on its aspect ratio kept
 */
export const refitSelectionFrameAfterFlowDrop = (
	result: CanvasControllerState,
	previousState: CanvasControllerState,
	registries: ConnectorRouteRegistries,
): CanvasControllerState => {
	if (
		result.multiSelectGroup === null ||
		!isRestackedByDrop(result, previousState)
	) {
		return result;
	}
	return {
		...result,
		multiSelectGroup: createMultiSelectGroup(
			result.selection.objectIds,
			result.objects,
			registries,
			result.multiSelectGroup,
		),
	};
};
