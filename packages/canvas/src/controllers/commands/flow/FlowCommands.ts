import { readFlowSpacing } from "@jiscribe/doc/model/objects/primitives/flow/FlowDoc";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isConnectorState } from "../../../states/objects/connector/ConnectorState";
import { isFlowState } from "../../../states/objects/primitives/flow/FlowState";
import type { FlowState } from "../../../states/objects/primitives/flow/FlowState";
import { isGroupState } from "../../../states/objects/primitives/group/GroupState";
import { calcStateRotatedBounds } from "../../../states/utils/calcStateRotatedBounds";
import {
	findParentFlow,
	withChildIds,
} from "../../../states/utils/containerState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createMultiSelectGroup } from "../../selection/readers/createMultiSelectGroup";
import { closeStencilPopups } from "../../utils/closeStencilPopups";
import { createCowObjects, materializeObjects } from "../../utils/cowObjects";
import { moveObjectTree } from "../../utils/moveObjectTree";
import { sortObjectIdsByZOrder } from "../../utils/sortObjectIdsByZOrder";
import type { ExecutableCommand } from "../CommandTypes";

/** Room left between a flow's right edge and what is taken out of it, in px (the doc layer's removeFromFlow leaves the same). */
const REMOVED_FROM_FLOW_OFFSET = 40;

/**
 * What a selection to stack into a flow splits into: the one flow it holds, and the
 * root objects to stack, in z order. Null when the selection is not one flow and at
 * least one object a flow can stack — an object at the root that is not a
 * connector, not a flow and not a turned group.
 */
const resolveFlowPlacement = (
	state: CanvasControllerState,
): { flow: FlowState; stackedIds: string[] } | null => {
	const selected = state.selection.objectIds.map((id) => state.objects[id]);
	const flows = selected.filter(isFlowState);
	if (flows.length !== 1) {
		return null;
	}
	const others = selected.filter((object) => !isFlowState(object));
	if (
		others.length === 0 ||
		others.some(
			(object) =>
				object === undefined ||
				object.parentId !== undefined ||
				isConnectorState(object) ||
				(isGroupState(object) && object.rotation !== 0),
		)
	) {
		return null;
	}
	return {
		flow: flows[0],
		stackedIds: sortObjectIdsByZOrder(
			others.map(({ id }) => id),
			state.objects,
			state.rootIds,
		),
	};
};

/** The state with the given objects selected and the multi-selection frame rebuilt around them. */
const selectObjects = (
	state: CanvasControllerState,
	ids: string[],
	registries: Parameters<typeof createMultiSelectGroup>[2],
): CanvasControllerState => ({
	...state,
	selection: { objectIds: ids, part: null },
	multiSelectGroup: createMultiSelectGroup(
		ids,
		state.objects,
		registries,
		null,
	),
	objectMenuOpenId: null,
	...closeStencilPopups(),
	lastDuplicate: null,
});

/**
 * Stacks the root objects selected with a flow at the bottom of that flow, back to
 * front in the order they were drawn. Where they go and how wide a text is made is
 * the flow's settling, which the reducer runs after this.
 */
export const PlaceInFlowCommand: ExecutableCommand = {
	id: "placeInFlow",
	label: { en: "Add to Flow", ja: "フロー列に入れる" },
	category: "arrange",

	canExecute: (state) => resolveFlowPlacement(state) !== null,

	execute: (state, registries) => {
		const placement = resolveFlowPlacement(state);
		if (placement === null) {
			return state;
		}
		const { flow, stackedIds } = placement;
		const stackedSet = new Set(stackedIds);
		const objects = { ...state.objects };
		objects[flow.id] = withChildIds(flow, [...flow.childIds, ...stackedIds]);
		for (const id of stackedIds) {
			objects[id] = { ...objects[id], parentId: flow.id };
		}
		return selectObjects(
			{
				...state,
				objects,
				rootIds: state.rootIds.filter((id) => !stackedSet.has(id)),
				commitVersion: state.commitVersion + 1,
			},
			stackedIds,
			registries,
		);
	},
};

/** The selected objects when every one of them is stacked in a flow, in z order; null otherwise. */
const resolveFlowChildren = (state: CanvasControllerState): string[] | null => {
	const ids = state.selection.objectIds;
	if (
		ids.length === 0 ||
		ids.some(
			(id) => findParentFlow(state.objects, state.objects[id]) === undefined,
		)
	) {
		return null;
	}
	return sortObjectIdsByZOrder(ids, state.objects, state.rootIds);
};

/**
 * Takes the selected children out of their flows, onto the root in front of
 * everything, laid out top to bottom in a column 40px right of the first one's
 * flow, from where the first one stood, with that flow's gap between them — the
 * doc layer's removeFromFlow placing them the same way. A text keeps the block
 * layout and the width the flow gave it.
 */
export const RemoveFromFlowCommand: ExecutableCommand = {
	id: "removeFromFlow",
	label: { en: "Take Out of Flow", ja: "フロー列から出す" },
	category: "arrange",

	canExecute: (state) => resolveFlowChildren(state) !== null,

	execute: (state, registries) => {
		const removedIds = resolveFlowChildren(state);
		if (removedIds === null) {
			return state;
		}
		const firstFlow = findParentFlow(
			state.objects,
			state.objects[removedIds[0]],
		) as FlowState;
		const { gap } = readFlowSpacing(firstFlow);
		const left = firstFlow.cx + firstFlow.width / 2 + REMOVED_FROM_FLOW_OFFSET;
		const boxes = removedIds.map((id) =>
			calcStateRotatedBounds(state.objects[id], state.objects),
		);
		let nextTop = boxes.find((box) => box !== null)?.y ?? 0;

		const removedSet = new Set(removedIds);
		const objects: Record<string, ObjectState> = createCowObjects(
			state.objects,
		);
		for (const flowId of new Set(
			removedIds.map((id) => state.objects[id]?.parentId as string),
		)) {
			const flow = state.objects[flowId] as FlowState;
			objects[flowId] = withChildIds(
				flow,
				flow.childIds.filter((childId) => !removedSet.has(childId)),
			);
		}
		removedIds.forEach((id, index) => {
			const box = boxes[index];
			if (box !== null) {
				moveObjectTree(
					id,
					state.objects,
					objects,
					{ x: left - box.x, y: nextTop - box.y },
					registries.objectBehavior,
				);
				nextTop += box.height + gap;
			}
			objects[id] = { ...objects[id], parentId: undefined };
		});
		return selectObjects(
			{
				...state,
				objects: materializeObjects(objects),
				rootIds: [...state.rootIds, ...removedIds],
				commitVersion: state.commitVersion + 1,
			},
			removedIds,
			registries,
		);
	},
};

/** The flow every selected object is stacked in, when they share one; undefined otherwise. */
const resolveSharedFlow = (
	state: CanvasControllerState,
): FlowState | undefined => {
	const ids = state.selection.objectIds;
	const flow = findParentFlow(state.objects, state.objects[ids[0]]);
	return flow !== undefined &&
		ids.every((id) => state.objects[id]?.parentId === flow.id)
		? flow
		: undefined;
};

/**
 * The flow's children with each selected one moved one place towards the top
 * (`step` -1) or the bottom (1), a run of selected children moving as a block,
 * the way the z-order commands step; null when nothing would move.
 */
const stepFlowChildren = (
	flow: FlowState,
	selectedIds: readonly string[],
	step: -1 | 1,
): string[] | null => {
	const selectedSet = new Set(selectedIds);
	const steppedIds = [...flow.childIds];
	let isMoved = false;
	const swap = (index: number): void => {
		const otherIndex = index + step;
		if (
			selectedSet.has(steppedIds[index]) &&
			otherIndex >= 0 &&
			otherIndex < steppedIds.length &&
			!selectedSet.has(steppedIds[otherIndex])
		) {
			[steppedIds[index], steppedIds[otherIndex]] = [
				steppedIds[otherIndex],
				steppedIds[index],
			];
			isMoved = true;
		}
	};
	if (step < 0) {
		for (let index = 1; index < steppedIds.length; index++) {
			swap(index);
		}
	} else {
		for (let index = steppedIds.length - 2; index >= 0; index--) {
			swap(index);
		}
	}
	return isMoved ? steppedIds : null;
};

const createStepInFlowCommand = (
	id: string,
	label: { en: string; ja: string },
	step: -1 | 1,
): ExecutableCommand => {
	const resolveSteppedIds = (state: CanvasControllerState): string[] | null => {
		if (state.selection.objectIds.length === 0) {
			return null;
		}
		const flow = resolveSharedFlow(state);
		return flow === undefined
			? null
			: stepFlowChildren(flow, state.selection.objectIds, step);
	};
	return {
		id,
		label,
		category: "arrange",
		canExecute: (state) => resolveSteppedIds(state) !== null,
		execute: (state) => {
			const flow = resolveSharedFlow(state);
			const steppedIds = resolveSteppedIds(state);
			if (flow === undefined || steppedIds === null) {
				return state;
			}
			return {
				...state,
				objects: {
					...state.objects,
					[flow.id]: withChildIds(flow, steppedIds),
				},
				commitVersion: state.commitVersion + 1,
			};
		},
	};
};

/** Moves the selected children of one flow one place up the stack. */
export const MoveUpInFlowCommand = createStepInFlowCommand(
	"moveUpInFlow",
	{ en: "Move Up in Flow", ja: "フロー列で上へ" },
	-1,
);

/** Moves the selected children of one flow one place down the stack. */
export const MoveDownInFlowCommand = createStepInFlowCommand(
	"moveDownInFlow",
	{ en: "Move Down in Flow", ja: "フロー列で下へ" },
	1,
);
