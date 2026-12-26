import type { EmbeddedCanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	embeddedCanvasToDoc,
	embeddedCanvasToState,
} from "../EmbeddedCanvasMapper";

const embeddedDoc = {
	version: 1,
	background: "#ffffff",
	root: [{ id: "inner", type: "rect", x: 0, y: 0, width: 10, height: 10 }],
};

describe("EmbeddedCanvasMapper", () => {
	it("round-trips the frame and the embedded document", () => {
		const doc = {
			id: "c1",
			type: "canvas",
			x: 10,
			y: 20,
			width: 320,
			height: 200,
			doc: embeddedDoc,
		} as unknown as EmbeddedCanvasDoc;

		const state = embeddedCanvasToState(doc);

		expect(state.cx).toBe(170);
		expect(state.cy).toBe(120);
		expect(embeddedCanvasToDoc(state)).toEqual(doc);
	});

	it("carries the embedded document as the same object both ways, never a copy", () => {
		const doc = {
			id: "c1",
			type: "canvas",
			x: 10,
			y: 20,
			width: 320,
			height: 200,
			doc: embeddedDoc,
		} as unknown as EmbeddedCanvasDoc;

		const state = embeddedCanvasToState(doc);

		expect(state.doc).toBe(embeddedDoc);
		expect(embeddedCanvasToDoc(state).doc).toBe(embeddedDoc);
	});

	it("carries no turn fields, the frame being never turned", () => {
		const doc = {
			id: "c1",
			type: "canvas",
			x: 0,
			y: 0,
			width: 320,
			height: 200,
			doc: embeddedDoc,
		} as unknown as EmbeddedCanvasDoc;

		const state = embeddedCanvasToState(doc);

		expect(state).not.toHaveProperty("rotation");
		expect(state).not.toHaveProperty("scaleX");
	});
});
