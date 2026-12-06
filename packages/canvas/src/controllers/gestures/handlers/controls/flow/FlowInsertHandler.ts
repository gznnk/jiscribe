import { parseFlowInsertControlAction } from "./flowInsertControlAction";
import { isFlowState } from "../../../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { closeStencilPopups } from "../../../../utils/closeStencilPopups";
import { ControlStrategy } from "../../../registry/ControlStrategy";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";

/**
 * Handles a flow's "+" (FlowInsertControlsLayer): a click or a double click opens
 * the context menu at the pointer for the place the "+" stands for
 * (`contextMenuPosition.flowInsert`), whose items put a paragraph or a figure there
 * (InsertFlowChildCommands). Nothing else does anything: a press leaves the selection
 * alone and a drag from it stays `"inert"`, moving no flow.
 *
 * Target format: data-id=<flowId>, data-action="flow-insert:<index>"
 * (flowInsertControlAction).
 */
export class FlowInsertHandler extends ControlStrategy {
	supports(event: CanvasEvent): boolean {
		return (
			event.targetKind === "control" &&
			parseFlowInsertControlAction(event.targetAction) !== null
		);
	}

	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
	): CanvasControllerState {
		if (event.type !== "click" && event.type !== "doubleClick") {
			return state;
		}
		const flowId = event.targetId;
		const index = parseFlowInsertControlAction(event.targetAction);
		const flow = flowId === undefined ? undefined : state.objects[flowId];
		if (!isFlowState(flow) || index === null || index > flow.childIds.length) {
			return state;
		}
		return {
			...state,
			contextMenuPosition: {
				clientX: event.clientLast.x,
				clientY: event.clientLast.y,
				flowInsert: { flowId: flow.id, index },
			},
			// A new context menu supersedes any open ObjectMenu / category flyout.
			objectMenuOpenId: null,
			...closeStencilPopups(),
		};
	}
}
