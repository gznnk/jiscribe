import { isStackableInFlow } from "../../../../states/utils/parentState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { addStencilObject } from "../../../utils/addStencilObject";
import { applyFlowDrop } from "../../../utils/applyFlowDrop";
import {
	createDragStartExtraKey,
	readDragStartExtra,
	withDragStartExtra,
} from "../../../utils/dragStartExtras";
import {
	collectFlowIds,
	findFlowUnderPointer,
	resolveFlowDropTarget,
} from "../../../utils/flowDrop";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";

/**
 * What a drag off the StencilLibrary settles about flows at its dragStart, read on
 * every frame instead of walking the document again. Filed in the start snapshot
 * under {@link STENCIL_FLOW_DROP_FACTS_KEY}.
 */
export type StencilFlowDropFacts = {
	/** The flows at the root, the front-most first (collectFlowIds). */
	flowIds: readonly string[];
	/** Whether a flow stacks the shape the dragged preset makes (isStackableInFlow); false leaves every frame to the free placement. */
	isStackable: boolean;
};

/** The start snapshot key a stencil drag's {@link StencilFlowDropFacts} are filed under. */
export const STENCIL_FLOW_DROP_FACTS_KEY =
	createDragStartExtraKey<StencilFlowDropFacts>("stencilFlowDropFacts");

/**
 * The frames of a drag off the StencilLibrary spent over a flow with Alt up: each
 * shows where a release would stack the new shape (resolveFlowDropTarget), with
 * the ghost on the pointer and no snap, and the release makes the shape and puts
 * it there (applyFlowDrop). Its supports() reads neither `targetKind` nor
 * `targetId`, so only StencilLibraryItemHandler routes to it, never a registry.
 */
export const StencilFlowDropHandler: GestureHandler = {
	beforeDragStart(state, _event, registries) {
		const { drag } = state;
		if (drag?.kind !== "stencil") {
			return state;
		}
		const { preset, startSnapshot } = drag;
		// The shape is made only to ask the flow rule about it, and dropped: the
		// factory has no side effect a discarded shape leaves behind (DragGhost makes
		// one on every render too).
		const probeState = registries.objectMapper.toState(
			registries.objectFactory.createDoc(
				preset.objectType,
				{ x: 0, y: 0 },
				preset.defaultOverrides,
			),
		);
		return withDragStartExtra(state, STENCIL_FLOW_DROP_FACTS_KEY, {
			flowIds: collectFlowIds(state.rootIds, startSnapshot.objects),
			isStackable: isStackableInFlow(probeState),
		});
	},

	supports(event: CanvasEvent, state: CanvasControllerState): boolean {
		if (event.type !== "drag" && event.type !== "dragEnd") {
			return false;
		}
		const { drag } = state;
		if (drag?.kind !== "stencil") {
			return false;
		}
		const facts = readDragStartExtra(
			drag.startSnapshot,
			STENCIL_FLOW_DROP_FACTS_KEY,
		);
		return (
			facts !== undefined &&
			facts.flowIds.length > 0 &&
			facts.isStackable &&
			!event.mods.alt &&
			findFlowUnderPointer(
				event.last,
				facts.flowIds,
				drag.startSnapshot.objects,
			) !== undefined
		);
	},

	handle(state, event, registries) {
		const { drag } = state;
		if (drag?.kind !== "stencil") {
			return state;
		}
		const facts = readDragStartExtra(
			drag.startSnapshot,
			STENCIL_FLOW_DROP_FACTS_KEY,
		);
		if (facts === undefined) {
			return state;
		}
		const target = resolveFlowDropTarget({
			pointer: event.last,
			isAltHeld: event.mods.alt,
			flowIds: facts.flowIds,
			movedIds: [],
			isMovedStackable: facts.isStackable,
			objects: drag.startSnapshot.objects,
		});

		if (event.type === "drag") {
			// A flow places what drops into it, so nothing snaps on the way there.
			return {
				...state,
				drag: {
					...drag,
					ghostPosition: event.last,
					snapFeedback: null,
					flowDrop: { target },
				},
			};
		}
		if (event.type !== "dragEnd") {
			return state;
		}

		const placed = addStencilObject(
			state,
			drag.preset,
			drag.ghostPosition,
			registries,
		);
		const drop = applyFlowDrop(
			placed.objects,
			placed.rootIds,
			placed.objects,
			[placed.selection.objectIds[0]],
			target,
		);
		return drop.kind === "restacked"
			? { ...placed, objects: drop.objects, rootIds: drop.rootIds }
			: placed;
	},
};
