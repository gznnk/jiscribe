// What the host is told of a merge of the person's unsaved edits onto a newer
// file (./useDocSync), for get_changes to report what of theirs was dropped.

import type { CanvasDoc } from "@jiscribe/canvas";

import { MAX_DROPPED_EDITS } from "../shared/canvasHostProtocol";
import type {
	CanvasMergeConflict,
	DroppedCanvasEdits,
} from "../shared/canvasMergeConflict";

/**
 * How the person's unsaved edits went onto a newer file: merged (conflicts naming
 * what was dropped), or not at all
 */
export type UnsavedEditsMerge =
	| { kind: "merged"; doc: CanvasDoc; conflicts: CanvasMergeConflict[] }
	| { kind: "failed" };

/**
 * The person's edits a merge dropped, as the host is to be told of them.
 *
 * @param merge The merge made as a newer file was drawn; null when there was
 *   nothing to merge
 * @returns `"all"` for a merge that failed (the edits were drawn over) or one
 *   naming more than MAX_DROPPED_EDITS conflicts, which the host refuses; the
 *   conflicts themselves otherwise; null when nothing was dropped
 */
export const calcEditsDroppedByMerge = (
	merge: UnsavedEditsMerge | null,
): DroppedCanvasEdits | null => {
	if (merge === null) {
		return null;
	}
	if (merge.kind === "failed") {
		return "all";
	}
	if (merge.conflicts.length === 0) {
		return null;
	}
	return merge.conflicts.length > MAX_DROPPED_EDITS ? "all" : merge.conflicts;
};
