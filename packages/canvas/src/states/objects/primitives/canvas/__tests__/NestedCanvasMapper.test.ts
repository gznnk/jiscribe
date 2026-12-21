import type { NestedCanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { nestedCanvasToDoc, nestedCanvasToState } from "../NestedCanvasMapper";

const nestedDoc = {
	version: 1,
	background: "#ffffff",
	root: [{ id: "inner", type: "rect", x: 0, y: 0, width: 10, height: 10 }],
};

describe("NestedCanvasMapper", () => {
	it("round-trips the frame and the nested document", () => {
		const doc = {
			id: "c1",
			type: "canvas",
			x: 10,
			y: 20,
			width: 320,
			height: 200,
			doc: nestedDoc,
		} as unknown as NestedCanvasDoc;

		const state = nestedCanvasToState(doc);

		expect(state.cx).toBe(170);
		expect(state.cy).toBe(120);
		expect(nestedCanvasToDoc(state)).toEqual(doc);
	});

	it("carries the nested document as the same object both ways, never a copy", () => {
		const doc = {
			id: "c1",
			type: "canvas",
			x: 10,
			y: 20,
			width: 320,
			height: 200,
			doc: nestedDoc,
		} as unknown as NestedCanvasDoc;

		const state = nestedCanvasToState(doc);

		expect(state.doc).toBe(nestedDoc);
		expect(nestedCanvasToDoc(state).doc).toBe(nestedDoc);
	});

	it("carries no turn fields, the frame being never turned", () => {
		const doc = {
			id: "c1",
			type: "canvas",
			x: 0,
			y: 0,
			width: 320,
			height: 200,
			doc: nestedDoc,
		} as unknown as NestedCanvasDoc;

		const state = nestedCanvasToState(doc);

		expect(state).not.toHaveProperty("rotation");
		expect(state).not.toHaveProperty("scaleX");
	});
});
