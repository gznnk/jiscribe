import { closeStencilPopups } from "./closeStencilPopups";
import { EMPTY_SELECTION } from "./emptySelection";
import { NORMAL_MODE } from "./normalMode";
import type { CanvasControllerState } from "../../CanvasTypes";

/**
 * Transient UI/interaction fields of CanvasControllerState.
 *
 * These are cleared as a set whenever the underlying object set is swapped out
 * (history navigation — see restoreHistorySnapshot, which then re-selects what
 * the restored objects still hold — and external sync) or the canvas is
 * initialized. They are not part of CanvasDoc and carry no history.
 *
 * The two sidebars (`stencilLibraryPanel` / `propertyPanel`) are deliberately absent:
 * they are persistent chrome that outlives the document shown between them.
 * `previewOwner` is absent on the same terms: a document swapped in while
 * previewing is previewed too. So is `enteredCanvas`: whoever swaps the document
 * says which one the person ends up in.
 *
 * Kept as a `Pick` so the field list stays type-locked to CanvasControllerState:
 * renaming a field there fails to compile here.
 */
export type UiStateReset = Pick<
	CanvasControllerState,
	| "selection"
	| "mode"
	| "pathPreview"
	| "drag"
	| "inertialScrolling"
	| "isPressHeld"
	| "dragStartCaches"
	| "contextMenuPosition"
	| "objectMenuOpenId"
	| "stencilLibraryOpenCategory"
	| "isOtherShapesPopoverOpen"
	| "pendingBusyCommandId"
	| "pendingScopeChange"
	| "multiSelectGroup"
	| "selectionPolyRotation"
	| "lastDuplicate"
>;

/**
 * Returns the reset values for every transient UI/interaction field.
 *
 * Single source of truth for the "clear all UI state" list previously duplicated
 * across history navigation, external sync, and initialization. Spread over a
 * state to clear them all at once: `{ ...state, ...resetUiState() }`.
 *
 * Returns a fresh object (with a fresh `dragStartCaches`) on every call so no
 * mutable reference is shared between states.
 */
export const resetUiState = (): UiStateReset => ({
	selection: EMPTY_SELECTION,
	// Both an open text edit and an armed drawing tool go with the document.
	mode: NORMAL_MODE,
	// Goes with the path `mode` held.
	pathPreview: null,
	// cancelPendingGesture() drops an in-flight drag without firing dragEnd, so this
	// reset is what keeps the drag from outliving the gesture on an external swap.
	drag: null,
	// Same reason as drag: cancelPendingGesture() may kill a fling during
	// the swap, and the flag must not outlive it.
	inertialScrolling: false,
	// Same reason as drag: a press cancelPendingGesture() drops fires no gesture
	// to lower it.
	isPressHeld: false,
	dragStartCaches: { keyPoints: {}, snapCandidates: null },
	contextMenuPosition: null,
	objectMenuOpenId: null,
	...closeStencilPopups(),
	pendingBusyCommandId: null,
	pendingScopeChange: null,
	multiSelectGroup: null,
	// The angle belongs to the selection, which goes here as well.
	selectionPolyRotation: null,
	lastDuplicate: null,
});
