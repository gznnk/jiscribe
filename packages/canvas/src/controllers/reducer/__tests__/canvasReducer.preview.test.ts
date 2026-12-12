import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import {
	applyActions,
	runCommands,
	testReducerRegistries,
} from "./support/dispatch";
import { twoRectsDoc } from "./support/fixtures";
import { restoreHistorySnapshot } from "../../history/restoreHistorySnapshot";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";

/**
 * Preview edits and selects nothing, whichever entry asks: the host's handle
 * reaches the reducer through SET_SELECTION and REVERT_HISTORY, which refuse
 * it there as the commands do.
 */

/** rect-1 moved once (one undo entry), then the toggle's preview entered. */
const movedThenPreviewed = () => {
	const start = createTestState(twoRectsDoc, {
		selection: selectionOf(["rect-1"]),
	});
	const moved = runCommands(start, "move-right");
	const previewed = runCommands(moved, "togglePreview");
	return { start, moved, previewed };
};

describe("canvasReducer - preview", () => {
	it("refuses a host's SET_SELECTION", () => {
		const { previewed } = movedThenPreviewed();

		const next = applyActions(previewed, [
			{ type: "SET_SELECTION", ids: ["rect-1"] },
		]);

		expect(next).toBe(previewed);
	});

	it("refuses a host's REVERT_HISTORY", () => {
		const { start, previewed } = movedThenPreviewed();
		expect(previewed.history.past).toHaveLength(1);

		const next = applyActions(previewed, [
			{ type: "REVERT_HISTORY", entry: start.history.present.source },
		]);

		expect(next).toBe(previewed);
	});

	it("refuses undo", () => {
		const { previewed } = movedThenPreviewed();

		const next = runCommands(previewed, "undo");

		expect(next.objects).toBe(previewed.objects);
		expect(next.history.past).toHaveLength(1);
	});

	it("keeps preview across a history restore, as it keeps the chrome", () => {
		const { previewed } = movedThenPreviewed();
		const { past, present } = previewed.history;

		const restored = restoreHistorySnapshot(
			previewed,
			{ past: [], present: past[0], future: [present] },
			testReducerRegistries,
		);

		expect(restored.previewOwner).toBe("toggle");
	});
});
