import type { CanvasControllerState } from "../../CanvasTypes";
import type { ClipboardData } from "../../commands/selection/ClipboardData";

/**
 * The objects the internal clipboard holds, for a test that copied objects.
 * Throws when it holds parts or nothing, so the test fails at the read.
 */
export const readCopiedObjects = (
	state: CanvasControllerState,
): ClipboardData => {
	const clipboard = state.internalClipboard;
	if (clipboard?.kind !== "objects") {
		throw new Error("the internal clipboard holds no objects");
	}
	return clipboard.data;
};
