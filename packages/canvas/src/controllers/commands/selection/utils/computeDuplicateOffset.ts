import type { CanvasControllerState } from "../../../CanvasTypes";
import { getSelectionCenter } from "../../../selection/readers/getSelectionCenter";

/** Default offset used when the move-aware offset does not apply. */
export const DUPLICATE_OFFSET = { x: 20, y: 20 };

/**
 * Whether the objects created by the previous Duplicate/Paste are exactly the current
 * selection, which is the condition for chaining the next one off them.
 *
 * @param state - Compared as sets, so the order of the selection does not matter
 */
export function isLastDuplicateStillSelected(
	state: CanvasControllerState,
): boolean {
	const { lastDuplicate } = state;
	const { objectIds: selectedIds } = state.selection;
	if (!lastDuplicate || lastDuplicate.newIds.length !== selectedIds.length) {
		return false;
	}

	const lastSet = new Set(lastDuplicate.newIds);
	return selectedIds.every((id) => lastSet.has(id));
}

/**
 * Computes the move-aware offset.
 *
 * - When the objects created by the previous duplicate are currently selected:
 *     repeat the gap the user has set up between them and their source, which is
 *     the previous offset plus however far they were moved since (the Figma
 *     approach); if barely moved, keep the previous offset
 * - Otherwise: use DUPLICATE_OFFSET
 */
export function computeDuplicateOffset(state: CanvasControllerState): {
	x: number;
	y: number;
} {
	const { lastDuplicate } = state;
	const { objectIds: selectedIds } = state.selection;
	if (!lastDuplicate || !isLastDuplicateStillSelected(state)) {
		return DUPLICATE_OFFSET;
	}

	// Get the current selection center
	const center = getSelectionCenter(state, selectedIds);
	if (!center) {
		return lastDuplicate.offset;
	}

	const dx = center.cx - lastDuplicate.cx;
	const dy = center.cy - lastDuplicate.cy;

	// Barely moved (less than 1px) → keep the previous offset
	if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
		return lastDuplicate.offset;
	}

	// lastDuplicate's center is where the copies landed, `offset` past the center
	// they were placed from, so adding the move gives the gap to that source. After
	// a paste re-centered on the view, `offset` is the restarted step rather than
	// the jump, so the walk goes on from the re-centered copy.
	return { x: lastDuplicate.offset.x + dx, y: lastDuplicate.offset.y + dy };
}
