import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { resolveDrawnState } from "../MovePreview";
import type { MovePreview } from "../MovePreview";

const stateOf = (id: string): ObjectState => ({ id, type: "rect" });

const startState = stateOf("a");
const movedState = stateOf("a");
const movePreview: MovePreview = {
	delta: { x: 10, y: 0 },
	translatedIds: new Set(["a"]),
	startObjects: { a: startState, b: stateOf("b") },
};

describe("resolveDrawnState", () => {
	it("is the current state outside a move", () => {
		expect(resolveDrawnState(movedState, undefined, null)).toBe(movedState);
	});

	it("is the drag-start state of an object the move translated, and of no other", () => {
		const otherState = stateOf("b");
		expect(resolveDrawnState(movedState, movePreview, null)).toBe(startState);
		expect(resolveDrawnState(otherState, movePreview, null)).toBe(otherState);
	});

	it("is the current state of the object under text edit even in a move", () => {
		expect(resolveDrawnState(movedState, movePreview, "a")).toBe(movedState);
	});
});
