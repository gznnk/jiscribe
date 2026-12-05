import type { ObjectState } from "../../../states/objects/base/ObjectState";
import {
	isFlowState,
	isPlacedByParentState,
} from "../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { collectCowChangedKeys } from "../../utils/cowObjects";
import { layoutStateFlows } from "../../utils/layoutStateFlows";
import type { SettleStep } from "../SettleStepTypes";

/**
 * The flow an object is, or holds it directly, read in `objects`. What a figure holds
 * leaves the stack alone, a figure's box being its own frame.
 */
const findFlowOf = (
	object: ObjectState | undefined,
	objects: Readonly<Record<string, ObjectState>>,
): string | undefined => {
	if (isFlowState(object)) {
		return object.id;
	}
	return object !== undefined && isPlacedByParentState(object, objects)
		? object.parentId
		: undefined;
};

/**
 * The flows the change from `previousObjects` to `objects` can have unsettled: a
 * flow rewritten or new (its fields, its `childIds`), the flow holding a child
 * rewritten or added, and the flow a child removed or moved elsewhere left.
 */
const collectFlowIdsToLayOut = (
	objects: Record<string, ObjectState>,
	previousObjects: Record<string, ObjectState>,
	changedIds: ReadonlySet<string> | null,
): Set<string> => {
	const flowIds = new Set<string>();
	const collectIfChanged = (id: string): void => {
		const object = objects[id];
		const previousObject = previousObjects[id];
		if (object === previousObject) {
			return;
		}
		const flowId = findFlowOf(object, objects);
		if (flowId !== undefined) {
			flowIds.add(flowId);
		}
		if (
			previousObject !== undefined &&
			previousObject.parentId !== object?.parentId
		) {
			const leftFlowId = findFlowOf(previousObject, previousObjects);
			if (leftFlowId !== undefined && objects[leftFlowId] !== undefined) {
				flowIds.add(leftFlowId);
			}
		}
	};
	if (changedIds) {
		changedIds.forEach(collectIfChanged);
	} else {
		Object.keys(objects).forEach(collectIfChanged);
		for (const id of Object.keys(previousObjects)) {
			if (objects[id] === undefined) {
				collectIfChanged(id);
			}
		}
	}
	return flowIds;
};

/** Whether a flow stands among `rootIds`, the only place one may stand. */
const holdsRootFlow = (
	rootIds: readonly string[],
	objects: Readonly<Record<string, ObjectState>>,
): boolean => rootIds.some((id) => isFlowState(objects[id]));

/** Whether the open drag works on a flow's own child (a figure's height) rather than on a flow. */
const isDraggingFlowChild = (state: CanvasControllerState): boolean =>
	state.selection.objectIds.some((id) =>
		isPlacedByParentState(state.objects[id], state.objects),
	);

/**
 * Lays out the flows the change reached, against what changed since `baseObjects`
 * (whose roots are `baseRootIds`), reading each child from `childSourceObjects`.
 */
const layoutChangedFlows = (
	state: CanvasControllerState,
	baseRootIds: readonly string[],
	baseObjects: Record<string, ObjectState>,
	childSourceObjects: Record<string, ObjectState>,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	if (state.objects === baseObjects) {
		return state;
	}
	const changedIds = collectCowChangedKeys(state.objects, baseObjects);
	// Only where every object would be compared: the roots are checked for a flow
	// first, a document without one being the common case. Where the changed ids
	// are known, they are fewer than the roots.
	if (
		changedIds === null &&
		!holdsRootFlow(state.rootIds, state.objects) &&
		!holdsRootFlow(baseRootIds, baseObjects)
	) {
		return state;
	}
	const flowIds = collectFlowIdsToLayOut(
		state.objects,
		baseObjects,
		changedIds,
	);
	if (flowIds.size === 0) {
		return state;
	}
	const objects = layoutStateFlows(
		state.objects,
		flowIds,
		childSourceObjects,
		registries,
	);
	return objects === state.objects ? state : { ...state, objects };
};

/**
 * The flow type's `"placement"` settle step (its `settleSteps`): lays out each flow
 * an edit reached (layoutStateFlows) — a text measured again, a figure's height
 * changed, a child added or removed, the flow's own width, spacing or place changed,
 * a flow pasted or duplicated. An edit to what a figure holds alone lays out nothing.
 *
 * Which transitions it lays out on, and against what:
 *
 * - Not mid-drag, except a transform drag that leaves what flows hold alone (a
 *   flow's own width being dragged), which is laid out on every frame from the
 *   children as the drag found them (`startSnapshot.objects`), so a frame never
 *   builds on what an earlier one wrote. A move drag, and a figure's height being
 *   dragged, overlaps its neighbours until it lands (a move is drawn as one shifted
 *   preview, MovePreview, which a layout per frame would break).
 * - On the transition that closes a drag, against the objects the drag started
 *   from, so what the whole drag changed is laid out there.
 * - Otherwise against `previousState`, undo and redo included: an entry is
 *   recorded after the settling, so its flows are laid out already and stay the
 *   same objects unless the text was measured again since.
 */
export const flowPlacementSettleStep: SettleStep = {
	kind: "placement",
	settle: (state, { previousState, registries }) => {
		const { drag } = state;
		if (drag !== null) {
			if (drag.kind !== "transform" || isDraggingFlowChild(state)) {
				return state;
			}
			return layoutChangedFlows(
				state,
				previousState.rootIds,
				previousState.objects,
				drag.startSnapshot.objects,
				registries,
			);
		}
		return layoutChangedFlows(
			state,
			previousState.rootIds,
			previousState.drag === null
				? previousState.objects
				: previousState.drag.startSnapshot.objects,
			state.objects,
			registries,
		);
	},
};
