import { describe, expect, it } from "vitest";

import { isValidEmbeddedCanvasState } from "../validateEmbeddedCanvasState";

const validEmbeddedCanvas = {
	id: "c1",
	type: "canvas",
	cx: 0,
	cy: 0,
	width: 320,
	height: 200,
	doc: { version: 1, root: [] },
};

describe("isValidEmbeddedCanvasState", () => {
	it("accepts a frame holding a document", () => {
		expect(isValidEmbeddedCanvasState(validEmbeddedCanvas)).toBe(true);
	});

	it("rejects another type and a missing frame field", () => {
		expect(
			isValidEmbeddedCanvasState({ ...validEmbeddedCanvas, type: "rect" }),
		).toBe(false);
		expect(
			isValidEmbeddedCanvasState({ ...validEmbeddedCanvas, width: undefined }),
		).toBe(false);
	});

	it("rejects a doc that is missing, of another version or without a root array", () => {
		expect(
			isValidEmbeddedCanvasState({ ...validEmbeddedCanvas, doc: undefined }),
		).toBe(false);
		expect(
			isValidEmbeddedCanvasState({
				...validEmbeddedCanvas,
				doc: { version: 2, root: [] },
			}),
		).toBe(false);
		expect(
			isValidEmbeddedCanvasState({
				...validEmbeddedCanvas,
				doc: { version: 1, root: {} },
			}),
		).toBe(false);
	});
});
