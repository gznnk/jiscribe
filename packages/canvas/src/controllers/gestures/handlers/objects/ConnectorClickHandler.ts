import { isConnectorLabelPart } from "../../../../rendering/objects/connector/ConnectorLabel/isConnectorLabelPart";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { selectConnectorAlone } from "../../../selection/writers/selectConnectorAlone";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";
import { isPerTargetInteraction } from "../utils/isPerTargetInteraction";
import { selectPartByClick } from "../utils/selectPartByClick";
import { startConnectorLabelEdit } from "../utils/startConnectorLabelEdit";

/**
 * Handles click events on connectors.
 * A connector is selected on its own: selecting one replaces whatever was
 * selected, and selecting a shape replaces it in turn. A click on the label box
 * also picks the label one level below the connector (its `"textSlot"` part,
 * which the box addresses); a click on the line leaves nothing picked.
 *
 * Label editing (the `text.label` slot) starts on a double click, with the edit target
 * depending on whether a label exists:
 * - No committed label: a double click anywhere on the line starts editing
 *   (there is no label box to aim at yet), and the label being created takes the
 *   clicked point as its placement (carried in the textEdit mode until committed).
 * - Committed label: only a double click on the label box (isConnectorLabelPart)
 *   starts editing; a double click on the bare line just selects.
 * Either way, opening the editor picks the label too (startConnectorLabelEdit).
 *
 * While editing, the label box under the editor takes no pointer (ConnectorLabel's
 * `isEditing`) and the editor overlay (data-gesture="none") lies over it, so any
 * click that reaches this handler is outside the editor, and ConnectorEventHandler
 * has committed the pending edit before routing it here, like any other outside click.
 */
export const ConnectorClickHandler: GestureHandler = {
	supports(event: CanvasEvent): boolean {
		return (
			isPerTargetInteraction(event) &&
			event.targetKind === "connector" &&
			// Clicks only, whatever part they land on. Drags belong to the sibling
			// handlers: the label box to ConnectorLabelDragHandler, a segment band to
			// ConnectorSegmentSlideHandler or ConnectorSegmentMoveHandler depending
			// on which one it is (see ConnectorEventHandler).
			(event.type === "click" ||
				event.type === "pressed" ||
				event.type === "doubleClick")
		);
	},

	handle(
		state: CanvasControllerState,
		event: CanvasEvent,
		registries: ICanvasRegistries,
	): CanvasControllerState {
		const connectorId = event.targetId;
		let nextState = state;

		// A double click selects the connector, and starts label editing when it
		// hits the edit target (see the doc comment above).
		if (event.type === "doubleClick") {
			if (!connectorId) {
				return nextState;
			}
			return startConnectorLabelEdit(
				nextState,
				connectorId,
				event,
				isConnectorLabelPart(event.targetKind, event.targetPart),
				registries,
			);
		}

		// A press on a connector closes the context menu (button is guarded in supports, selection happens on click)
		if (event.type === "pressed") {
			nextState = { ...nextState, contextMenuPosition: null };
		}

		// A click selects the connector (clearing shape selection to enforce
		// exclusivity), then picks the label when the click landed on its box.
		if (event.type === "click" && connectorId) {
			nextState = selectConnectorAlone(nextState, connectorId);
			const connector = nextState.objects[connectorId];
			if (connector) {
				nextState = selectPartByClick(
					nextState,
					connector,
					// The label box carries its text slot's address; the line carries none.
					event.targetPart,
					registries.objectPartKind,
				);
			}
		}

		return nextState;
	},
};
