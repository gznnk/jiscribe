import type { ObjectPartKindRegistry } from "../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { clearAllSelection } from "../../../../selection/writers/clearAllSelection";
import { selectConnectorAlone } from "../../../../selection/writers/selectConnectorAlone";
import type { ConnectorRouteRegistries } from "../../../../utils/extent/VisualExtentRegistries";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { getAncestors } from "../../utils/getAncestors";
import { selectObjectByClick } from "../../utils/selectObjectByClick";
import { selectPartByClick } from "../../utils/selectPartByClick";

/**
 * Right-click and long press never add to the selection: Ctrl+right-click
 * extending a selection is not a behavior any editor offers, and the modifiers
 * on the event belong to whatever the menu command does.
 */
const NON_ADDITIVE_MODS = {
	shift: false,
	alt: false,
	ctrl: false,
	meta: false,
} as const;

/**
 * Selects what a context-menu gesture (right button or long press) landed on, so
 * the menu acts on the pointed-at shape rather than on whatever was selected
 * before. A target already in the selection, or inside a selected group, leaves
 * it untouched, which is what lets a multi-selection survive a right click on one
 * of its members (a left click would drill into the group instead). A connector
 * is picked into as a left click picks into it: its label when the gesture
 * landed on the label box, nothing below it otherwise, so a Delete from the menu
 * takes what was pointed at.
 *
 * The canvas background drops the selection, as a left click there does, so the
 * menu that opens is the canvas's own (see ContextMenu); a gap between the
 * members of a multi-selection is background too. While a drawing tool is armed
 * every shape is inert and the gesture lands on the background wherever it is
 * made, so nothing is dropped then: clearing would disarm the tool and discard
 * a path being placed (clearAllSelection).
 *
 * A control handle and a menu (the context menu itself included) keep the
 * selection as it is.
 *
 * @param state - Current canvas controller state
 * @param event - The right-button or longPress event; its targetKind /
 *   targetId choose the target and its own mods are ignored
 * @param registries - Per-canvas registries the multi-select frame resolves a
 *   selected connector's drawn route through (see createMultiSelectGroup), and
 *   the part kinds a connector's label pick is checked against
 *   (selectPartByClick)
 * @returns The state with the target selected, or with the selection cleared
 *   when the gesture landed on the background. state itself when it landed on
 *   a control or a menu, on the background with nothing selected or a drawing
 *   tool armed, on a shape already selected (itself or through an ancestor
 *   group), or on a connector already selected with the same pick below it
 */
export function selectContextMenuTarget(
	state: CanvasControllerState,
	event: CanvasEvent,
	registries: ConnectorRouteRegistries & {
		objectPartKind: ObjectPartKindRegistry;
	},
): CanvasControllerState {
	// Before the lookup below: the background's targetId names no object.
	if (event.targetKind === "canvas") {
		if (state.mode.kind === "draw" || state.selection.objectIds.length === 0) {
			return state;
		}
		return clearAllSelection(state);
	}

	const { targetId } = event;
	if (!targetId || !state.objects[targetId]) {
		return state;
	}

	// The two selectable kinds, matching ObjectEventHandler.supports (object) and
	// ConnectorClickHandler.supports (connector).
	if (event.targetKind === "object") {
		const selectedIds = state.selection.objectIds;
		const isCoveredBySelection =
			selectedIds.includes(targetId) ||
			getAncestors(state, targetId).some((ancestorId) =>
				selectedIds.includes(ancestorId),
			);
		if (isCoveredBySelection) {
			return state;
		}
		return selectObjectByClick(
			state,
			state.objects[targetId],
			NON_ADDITIVE_MODS,
			registries,
		);
	}
	if (event.targetKind === "connector") {
		const selectedState = selectConnectorAlone(state, targetId);
		return selectPartByClick(
			selectedState,
			selectedState.objects[targetId],
			// The label box carries its text slot's address; the line carries none.
			event.targetPart,
			registries.objectPartKind,
		);
	}
	return state;
}
