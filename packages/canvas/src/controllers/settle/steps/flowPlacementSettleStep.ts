import type { ObjectState } from "../../../states/objects/base/ObjectState";
import {
	findEnclosingFlow,
	isFlowState,
	isPlacedByParentState,
} from "../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../../selection/readers/createMultiSelectGroup";
import { collectCowChangedKeys } from "../../utils/cowObjects";
import { layoutStateFlows } from "../../utils/layoutStateFlows";
import type { SettleStep } from "../SettleStepTypes";

/** The flow an object is, or sits in at any depth, read in `objects`. */
const findFlowOf = (
	object: ObjectState | undefined,
	objects: Readonly<Record<string, ObjectState>>,
): string | undefined =>
	isFlowState(object) ? object.id : findEnclosingFlow(object, objects)?.id;

/**
 * The flows the change from `previousObjects` to `objects` can have unsettled: a
 * flow rewritten or new (its fields, its `childIds`), the flow above an object
 * rewritten or added, and the flow an object removed or moved elsewhere left.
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

/**
 * Whether the open drag works on what a flow holds — a child, or a shape inside a
 * figure in one — rather than on a flow or on nothing in a flow.
 */
const isDraggingFlowContent = (state: CanvasControllerState): boolean =>
	state.selection.objectIds.some(
		(id) => findEnclosingFlow(state.objects[id], state.objects) !== undefined,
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
 * Wraps the selection frame around where the layout put a multi-selection holding
 * a flow's child, which the command that made it (a paste, a duplicate) framed
 * where the children stood before. Such a selection is never moved, resized or
 * turned (readSelectionFreedom), so its frame is always the plain one
 * createMultiSelectGroup builds.
 */
const reframeSelectionInFlow = (
	state: CanvasControllerState,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const { multiSelectGroup, objects } = state;
	const selectedIds = state.selection.objectIds;
	if (
		multiSelectGroup === null ||
		!selectedIds.some((id) => isPlacedByParentState(objects[id], objects))
	) {
		return state;
	}
	return {
		...state,
		multiSelectGroup: createMultiSelectGroup(
			selectedIds,
			objects,
			registries,
			multiSelectGroup,
		),
	};
};

/**
 * The flow type's `"placement"` settle step (its `settleSteps`): lays out each flow
 * an edit reached (layoutStateFlows) — a child grown, moved, added or removed, the
 * flow's own width, spacing or place changed, a flow pasted or duplicated — after
 * the `"frame"` step has fitted the frames of the figures it holds.
 *
 * Which transitions it lays out on, and against what:
 *
 * - Not mid-drag, except a transform drag that leaves what flows hold alone (a
 *   flow's own width being dragged), which is laid out on every frame from the
 *   children as the drag found them (`startSnapshot.objects`), so a frame never
 *   builds on what an earlier one wrote. A move drag, and a transform drag of a
 *   flow's child or of a shape in one, overlaps its neighbours until it lands
 *   (a move is drawn as one shifted preview, MovePreview, which a layout per frame
 *   would break).
 * - On the transition that closes a drag, against the objects the drag started
 *   from, so what the whole drag changed is laid out there.
 * - Otherwise against `previousState`, undo and redo included: an entry is
 *   recorded after the settling, so its flows are laid out already and stay the
 *   same objects unless the text was measured again since. Where this lays a
 *   flow out, a multi-selection holding its child is framed again
 *   (reframeSelectionInFlow).
 */
export const flowPlacementSettleStep: SettleStep = {
	kind: "placement",
	settle: (state, { previousState, registries }) => {
		const { drag } = state;
		if (drag !== null) {
			if (drag.kind !== "transform" || isDraggingFlowContent(state)) {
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
		const laidOut = layoutChangedFlows(
			state,
			previousState.rootIds,
			previousState.drag === null
				? previousState.objects
				: previousState.drag.startSnapshot.objects,
			state.objects,
			registries,
		);
		return laidOut === state
			? state
			: reframeSelectionInFlow(laidOut, registries);
	},
};
