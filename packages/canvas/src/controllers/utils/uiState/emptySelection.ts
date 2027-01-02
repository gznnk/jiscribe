import type { CanvasSelection } from "../../selection/CanvasSelection";

/**
 * Nothing selected. One frozen instance every clearing writer hands over
 * (clearAllSelection / resetUiState / a press on empty canvas), so a clear that
 * changes nothing leaves the reference memoized readers compare by.
 */
export const EMPTY_SELECTION: CanvasSelection = Object.freeze({
	objectIds: Object.freeze([]),
	part: null,
});
