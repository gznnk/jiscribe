import { describe, expect, it } from "vitest";

import { isValidNestedCanvasState } from "../validateNestedCanvasState";

const validNestedCanvas = {
	id: "c1",
	type: "canvas",
	cx: 0,
	cy: 0,
	width: 320,
	height: 200,
	doc: { version: 1, root: [] },
};

describe("isValidNestedCanvasState", () => {
	it("accepts a frame holding a document", () => {
		expect(isValidNestedCanvasState(validNestedCanvas)).toBe(true);
	});

	it("rejects another type and a missing frame field", () => {
		expect(
			isValidNestedCanvasState({ ...validNestedCanvas, type: "rect" }),
		).toBe(false);
		expect(
			isValidNestedCanvasState({ ...validNestedCanvas, width: undefined }),
		).toBe(false);
	});

	it("rejects a doc that is missing, of another version or without a root array", () => {
		expect(
			isValidNestedCanvasState({ ...validNestedCanvas, doc: undefined }),
		).toBe(false);
		expect(
			isValidNestedCanvasState({
				...validNestedCanvas,
				doc: { version: 2, root: [] },
			}),
		).toBe(false);
		expect(
			isValidNestedCanvasState({
				...validNestedCanvas,
				doc: { version: 1, root: {} },
			}),
		).toBe(false);
	});
});
