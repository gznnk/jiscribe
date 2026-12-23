import { describe, expect, it } from "vitest";

import { applyActions } from "../../../reducer/__tests__/support/dispatch";
import {
	insideFrame,
	nudge,
	toScreen,
	openedOn,
	outerDoc,
} from "../../../reducer/__tests__/support/nestedCanvas";
import { calcEnteredCanvasRegion } from "../calcEnteredCanvasRegion";

/** frame-1's rect in `outerDoc`. */
const FRAME = { left: 200, top: 100, right: 300, bottom: 150 };

describe("calcEnteredCanvasRegion", () => {
	it("lies on screen where the frame was before it was entered", () => {
		const outside = openedOn(outerDoc());
		const inside = insideFrame();
		const region = calcEnteredCanvasRegion(inside.enteredCanvas!);
		const corners = [
			[
				{ x: FRAME.left, y: FRAME.top },
				{ x: region.left, y: region.top },
			],
			[
				{ x: FRAME.right, y: FRAME.bottom },
				{ x: region.right, y: region.bottom },
			],
		];
		for (const [outerCorner, innerCorner] of corners) {
			const before = toScreen(outside.viewport, outerCorner);
			const after = toScreen(inside.viewport, innerCorner);
			expect(after.x).toBeCloseTo(before.x, 8);
			expect(after.y).toBeCloseTo(before.y, 8);
		}
	});

	it("stays put when an edit inside changes the content's extent", () => {
		const inside = insideFrame();
		const edited = applyActions(inside, nudge("inner-2"));
		expect(edited.history.past.length).toBeGreaterThan(0);
		expect(calcEnteredCanvasRegion(edited.enteredCanvas!)).toEqual(
			calcEnteredCanvasRegion(inside.enteredCanvas!),
		);
	});
});
