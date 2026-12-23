import { advanceTextMeasurementGeneration } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { EnteredCanvas } from "../../../CanvasTypes";
import { composeWholeFileSource } from "../../../history/projectSnapshotToScope";
import {
	applyActions,
	testReducerRegistries,
} from "../../../reducer/__tests__/support/dispatch";
import {
	insideFrame,
	nudge,
} from "../../../reducer/__tests__/support/nestedCanvas";
import { composeOuterDocument } from "../composeOuterDocument";

/**
 * The outer document put back together: leaving installs it and an export of the
 * whole file draws it, so what it keeps by reference is what neither redraws. The
 * boxes a landed font changes are covered with those two callers.
 */

const enteredFrame = (): EnteredCanvas => {
	const { enteredCanvas } = insideFrame();
	if (enteredCanvas === null) {
		throw new Error("frame-1 was not entered");
	}
	return enteredCanvas;
};

describe("composeOuterDocument", () => {
	it("is the very outer document while its frame holds nothing newer", () => {
		const enteredCanvas = enteredFrame();
		const { outer, frameId } = enteredCanvas;
		expect(
			composeOuterDocument(
				enteredCanvas,
				outer.objects[frameId]!,
				testReducerRegistries,
			),
		).toBe(outer);
	});

	it("is still that one after the text measurement moved on, no box having moved", () => {
		const enteredCanvas = enteredFrame();
		const { outer, frameId } = enteredCanvas;
		advanceTextMeasurementGeneration();
		expect(
			composeOuterDocument(
				enteredCanvas,
				outer.objects[frameId]!,
				testReducerRegistries,
			),
		).toBe(outer);
	});

	it("replaces the frame object alone, leaving the entered canvas as it was", () => {
		const { enteredCanvas, history } = applyActions(
			insideFrame(),
			nudge("inner-1"),
		);
		const { outer, frameId } = enteredCanvas!;
		const committedFrame = composeWholeFileSource(
			history.present,
			testReducerRegistries.objectMapper,
		).objects[frameId]!;
		const heldFrame = outer.objects[frameId];

		const composed = composeOuterDocument(
			enteredCanvas!,
			committedFrame,
			testReducerRegistries,
		);

		expect(composed.objects[frameId]).toBe(committedFrame);
		expect(committedFrame).not.toBe(heldFrame);
		expect({ ...composed.objects, [frameId]: heldFrame }).toEqual(
			outer.objects,
		);
		expect(composed.objects["outer-1"]).toBe(outer.objects["outer-1"]);
		expect(composed.rootIds).toBe(outer.rootIds);
	});
});
