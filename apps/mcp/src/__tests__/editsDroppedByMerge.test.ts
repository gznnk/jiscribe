import type { CanvasDoc } from "@jiscribe/canvas";
import { describe, expect, it } from "vitest";

import { MAX_DROPPED_EDITS } from "../shared/canvasHostProtocol";
import type { CanvasMergeConflict } from "../shared/canvasMergeConflict";
import { calcEditsDroppedByMerge } from "../viewer/editsDroppedByMerge";

const emptyDoc: CanvasDoc = { version: 1, root: [] };

const conflictsOf = (count: number): CanvasMergeConflict[] =>
	Array.from({ length: count }, (_, index) => ({
		kind: "placement",
		id: `r${index}`,
	}));

describe("calcEditsDroppedByMerge", () => {
	it("tells nothing when there was no merge", () => {
		expect(calcEditsDroppedByMerge(null)).toBeNull();
	});

	it("tells nothing of a merge that dropped nothing", () => {
		expect(
			calcEditsDroppedByMerge({ kind: "merged", doc: emptyDoc, conflicts: [] }),
		).toBeNull();
	});

	it("tells all of the edits dropped when the merge failed", () => {
		expect(calcEditsDroppedByMerge({ kind: "failed" })).toBe("all");
	});

	it("names the conflicts of a merge that dropped some", () => {
		const conflicts = conflictsOf(MAX_DROPPED_EDITS);

		expect(
			calcEditsDroppedByMerge({ kind: "merged", doc: emptyDoc, conflicts }),
		).toBe(conflicts);
	});

	it("tells all, past the conflicts the host takes in one frame", () => {
		expect(
			calcEditsDroppedByMerge({
				kind: "merged",
				doc: emptyDoc,
				conflicts: conflictsOf(MAX_DROPPED_EDITS + 1),
			}),
		).toBe("all");
	});
});
