import { isMoveDragEvent } from "./utils/isMoveDragEvent";
import { moveDraggedSelection } from "./utils/moveDraggedSelection";
import { finishMoveDrag, openMoveDrag } from "./utils/moveDragLifecycle";
import type {
	CanvasControllerState,
	DragStartSnapshot,
	FlowDropTarget,
} from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { applyFlowDrop } from "../../../utils/applyFlowDrop";
import {
	readDragStartExtra,
	withDragStartExtra,
} from "../../../utils/dragStartExtras";
import {
	collectFlowDragFacts,
	FLOW_DRAG_FACTS_KEY,
	findFlowUnderPointer,
	resolveFlowDropTarget,
} from "../../../utils/flowDrop";
import type { FlowDragFacts } from "../../../utils/flowDrop";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";

/**
 * One frame of a drag that may drop into a flow: the drop target under the pointer,
 * whatever a snap or an axis lock does to the shapes, with the snap off while there
 * is one.
 */
const moveTowardsFlow = (
	state: CanvasControllerState,
	event: CanvasEvent,
	registries: ICanvasRegistries,
	facts: FlowDragFacts,
	startSnapshot: DragStartSnapshot,
): { state: CanvasControllerState; target: FlowDropTarget | null } => {
	const target = resolveFlowDropTarget({
		pointer: event.last,
		isAltHeld: event.mods.alt,
		flowIds: facts.flowIds,
		movedIds: state.selection.objectIds,
		isMovedStackable: facts.isMovedStackable,
		objects: startSnapshot.objects,
	});
	return {
		// A flow places what drops into it, so nothing snaps on the way there.
		state: moveDraggedSelection(state, event, registries, {
			isSnapOff: target !== null,
			frameDetail: { flowDrop: { target } },
		}),
		target,
	};
};

/**
 * The frames of a move drag that concern a flow (see ObjectEventHandler): every
 * frame of one that moves a flow's child, and the frames a selection a release can
 * put into a flow spends over one. What the drag does is FlowDragFacts', settled
 * once in beforeDragStart:
 * - `"drop"`: each frame finds where a release would put the selection
 *   (resolveFlowDropTarget) and the release puts it there, or takes the children
 *   out of their flows (applyFlowDrop); one that brought children back to the
 *   places they came from changes nothing and records nothing
 * - `"blocked"`: a flow would pull back a child moved with something no drop
 *   takes, so the drag moves nothing
 * - `"none"`: moves as a plain move drag, a flow carrying its children along
 */
export const FlowDropDragHandler: GestureHandler = {
	beforeDragStart(state) {
		const startSnapshot = state.drag?.startSnapshot;
		if (startSnapshot === undefined) {
			return state;
		}
		return withDragStartExtra(
			state,
			FLOW_DRAG_FACTS_KEY,
			collectFlowDragFacts(
				state.selection.objectIds,
				state.rootIds,
				startSnapshot.objects,
			),
		);
	},

	supports(event: CanvasEvent, state: CanvasControllerState): boolean {
		if (!isMoveDragEvent(event)) {
			return false;
		}
		const startSnapshot = state.drag?.startSnapshot;
		const facts = readDragStartExtra(startSnapshot, FLOW_DRAG_FACTS_KEY);
		if (
			startSnapshot === undefined ||
			facts === undefined ||
			facts.flowIds.length === 0
		) {
			return false;
		}
		// Taking a child out ends over no flow, and its flow is held unstacked till
		// then, so every frame of a drag holding one is this handler's.
		if (facts.holdsFlowChild) {
			return true;
		}
		return (
			facts.flowEffect === "drop" &&
			!event.mods.alt &&
			findFlowUnderPointer(event.last, facts.flowIds, startSnapshot.objects) !==
				undefined
		);
	},

	handle(state, event, registries) {
		const startSnapshot = state.drag?.startSnapshot;
		const facts = readDragStartExtra(startSnapshot, FLOW_DRAG_FACTS_KEY);
		if (startSnapshot === undefined || facts === undefined) {
			return state;
		}
		const claimedState =
			event.type === "dragStart" ? openMoveDrag(state) : state;
		if (facts.flowEffect === "blocked") {
			return event.type === "dragEnd"
				? finishMoveDrag(state, claimedState)
				: claimedState;
		}
		if (facts.flowEffect === "none") {
			const draggedState = moveDraggedSelection(
				claimedState,
				event,
				registries,
				{
					isSnapOff: false,
				},
			);
			return event.type === "dragEnd"
				? finishMoveDrag(state, draggedState)
				: draggedState;
		}

		const moved = moveTowardsFlow(
			claimedState,
			event,
			registries,
			facts,
			startSnapshot,
		);
		if (event.type !== "dragEnd") {
			return moved.state;
		}
		let draggedState = moved.state;
		const { drag } = draggedState;
		if (drag?.kind === "move") {
			const drop = applyFlowDrop(
				draggedState.objects,
				draggedState.rootIds,
				drag.startSnapshot.objects,
				draggedState.selection.objectIds,
				moved.target,
			);
			if (drop.kind === "returned") {
				return {
					...state,
					objects: drag.startSnapshot.objects,
					multiSelectGroup: drag.startSnapshot.multiSelectGroup,
				};
			}
			if (drop.kind === "restacked") {
				draggedState = {
					...draggedState,
					objects: drop.objects,
					rootIds: drop.rootIds,
				};
			}
		}
		return finishMoveDrag(state, draggedState);
	},
};
