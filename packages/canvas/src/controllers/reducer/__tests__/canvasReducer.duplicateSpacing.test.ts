import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { runCommands } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import type { CanvasControllerState } from "../../CanvasTypes";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";

/** One 10x10 rect at the origin, so its center sits at (5, 5). */
const oneRectDoc: CanvasDoc = {
	version: 1,
	root: [rectDoc("rect-1", 0, 0)],
} as unknown as CanvasDoc;

/** Ten Shift+Right nudges: moves the selection 100 to the right. */
const nudgeRightBy100 = Array.from({ length: 10 }, () => "move-right-large");

/** Two Shift+Left nudges: moves the selection 20 to the left. */
const nudgeLeftBy20 = ["move-left-large", "move-left-large"];

/** Center of the only selected object. */
const selectedCenter = (
	state: CanvasControllerState,
): { cx: number; cy: number } => {
	expect(state.selection.objectIds).toHaveLength(1);
	const selected = state.objects[state.selection.objectIds[0]] as unknown as {
		cx: number;
		cy: number;
	};
	return { cx: selected.cx, cy: selected.cy };
};

/**
 * A Duplicate repeated while its copy is still selected steps by the gap between that
 * copy and the shape it was duplicated from, however the copy was moved in between.
 */
describe("spaces repeated duplicates by the gap the user set", () => {
	const start = createTestState(oneRectDoc, {
		selection: selectionOf(["rect-1"]),
	});

	it("repeats the whole gap from the original once the copy is moved, not only the move", () => {
		const once = runCommands(start, "duplicate");
		expect(selectedCenter(once)).toEqual({ cx: 25, cy: 25 });

		// The copy now sits (120, 20) from the original at (5, 5).
		const moved = runCommands(once, ...nudgeRightBy100);
		const twice = runCommands(moved, "duplicate");
		expect(selectedCenter(twice)).toEqual({ cx: 245, cy: 45 });

		const thrice = runCommands(twice, "duplicate");
		expect(selectedCenter(thrice)).toEqual({ cx: 365, cy: 65 });
	});

	it("takes a correction of the latest copy as a change of the gap, not as the gap", () => {
		const twice = runCommands(
			start,
			"duplicate",
			...nudgeRightBy100,
			"duplicate",
		);
		expect(selectedCenter(twice)).toEqual({ cx: 245, cy: 45 });

		// Pulled back to (100, 20) from the copy before it.
		const corrected = runCommands(twice, ...nudgeLeftBy20);
		const thrice = runCommands(corrected, "duplicate");
		expect(selectedCenter(thrice)).toEqual({ cx: 325, cy: 65 });
	});
});
