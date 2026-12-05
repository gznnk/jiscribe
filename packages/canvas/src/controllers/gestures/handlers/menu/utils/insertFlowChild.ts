import { FigureFeatures } from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import { TextFeatures } from "@jiscribe/doc/model/objects/primitives/TextDoc";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import {
	type FlowState,
	isFlowState,
	readFlowStateFrame,
} from "../../../../../states/objects/primitives/flow/FlowState";
import type {
	CanvasControllerState,
	FlowInsertTarget,
} from "../../../../CanvasTypes";
import { StartTextEditCommand } from "../../../../commands/text/StartTextEditCommand";
import type { ICanvasRegistries } from "../../../../registries/ICanvasRegistries";
import { closeStencilPopups } from "../../../../utils/closeStencilPopups";

/** The types a flow's "+" puts in, in the order its menu lists them. */
export const FLOW_INSERT_CHILD_TYPES = [
	TextFeatures.type,
	FigureFeatures.type,
] as const;

/** One of {@link FLOW_INSERT_CHILD_TYPES}. */
export type FlowInsertChildType = (typeof FLOW_INSERT_CHILD_TYPES)[number];

/**
 * Whether this canvas can make a child of the type: a host restricting
 * `config.objectTypes` may leave either out (createCanvasRegistries).
 *
 * @param childType - The type asked about
 * @param registries - Where the type's factory is looked up
 */
export const isFlowInsertChildTypeRegistered = (
	childType: FlowInsertChildType,
	registries: Pick<ICanvasRegistries, "objectFactory">,
): boolean => registries.objectFactory.get(childType) !== undefined;

/**
 * Puts a new, empty child into a flow at a place its "+" stands for, made by the
 * type's factory with a fresh id; the flow's placement settle step stacks it and
 * what follows it (flowPlacementSettleStep).
 *
 * - `"figure"`: an empty figure of `FIGURE_CREATED_HEIGHT`, committed at once and
 *   selected, so the insertion is one history entry of its own.
 * - `"text"`: an empty paragraph, already in the block layout at the flow's inner
 *   width, with a text edit opened on it the way Enter opens one
 *   (StartTextEditCommand). It is left uncommitted and the draft marked
 *   (`TextEditDraft.uncommittedInsertion`): the commit of that edit records the
 *   insertion and the text together as one entry, and an edit ending empty or
 *   cancelled takes the paragraph out again (removeUncommittedInsertion).
 *
 * @param state - The canvas state; a text edit open on it refuses the insertion, the paragraph's edit having to be the only one
 * @param target - The flow and the place in its `childIds`
 * @param childType - What to put in
 * @param registries - The type's factory and mapper
 * @returns The state with the child in, or null when nothing can be put there: the
 *   target names no flow, the index lies outside 0 to the flow's child count (the
 *   flow changed since the place was offered), the type is not registered, or a
 *   text edit is open
 */
export const insertFlowChild = (
	state: CanvasControllerState,
	target: FlowInsertTarget,
	childType: FlowInsertChildType,
	registries: ICanvasRegistries,
): CanvasControllerState | null => {
	const flow = state.objects[target.flowId];
	if (
		!isFlowState(flow) ||
		!Number.isInteger(target.index) ||
		target.index < 0 ||
		target.index > flow.childIds.length ||
		!isFlowInsertChildTypeRegistered(childType, registries) ||
		state.mode.kind === "textEdit"
	) {
		return null;
	}

	const frame = readFlowStateFrame(flow);
	const innerWidth = frame.width - 2 * frame.padding;
	// Where it is made matters not: the settling moves it to its place in the stack.
	const doc = registries.objectFactory.createDoc(
		childType,
		{ x: frame.x + frame.width / 2, y: frame.y + frame.padding },
		childType === TextFeatures.type
			? { textLayout: "block", width: innerWidth }
			: undefined,
	);
	const child: ObjectState = {
		...registries.objectMapper.toState(doc),
		parentId: flow.id,
	};
	const childIds = [...flow.childIds];
	childIds.splice(target.index, 0, child.id);
	const stackingFlow: FlowState = { ...flow, childIds };

	const inserted: CanvasControllerState = {
		...state,
		objects: {
			...state.objects,
			[child.id]: child,
			[flow.id]: stackingFlow,
		},
		selection: { objectIds: [child.id], part: null },
		multiSelectGroup: null,
		objectMenuOpenId: null,
		...closeStencilPopups(),
	};
	if (childType !== TextFeatures.type) {
		return { ...inserted, commitVersion: state.commitVersion + 1 };
	}

	const opened = StartTextEditCommand.execute(inserted, registries);
	if (opened.mode.kind !== "textEdit") {
		return null;
	}
	return {
		...opened,
		mode: {
			kind: "textEdit",
			draft: { ...opened.mode.draft, uncommittedInsertion: true },
		},
	};
};
