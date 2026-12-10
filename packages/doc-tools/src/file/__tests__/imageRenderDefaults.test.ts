import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import {
	RENDER_CONTENT_MARGIN,
	resolveRenderBackground,
	resolveRenderContentMargin,
} from "../imageRenderDefaults";

const emptyDoc: CanvasDoc = { version: 1, root: [] };

describe("resolveRenderBackground", () => {
	it("paints white behind a document that names no background, and keeps one that does", () => {
		expect(resolveRenderBackground(emptyDoc, null)).toEqual({
			doc: { ...emptyDoc, background: "#ffffff" },
			transparent: false,
		});
		const darkDoc: CanvasDoc = { ...emptyDoc, background: "#000000" };
		expect(resolveRenderBackground(darkDoc, null)).toEqual({
			doc: darkDoc,
			transparent: false,
		});
	});

	it("paints the colour asked for over the document's own, and nothing for transparent", () => {
		const darkDoc: CanvasDoc = { ...emptyDoc, background: "#000000" };
		expect(resolveRenderBackground(darkDoc, "red")).toEqual({
			doc: { ...emptyDoc, background: "red" },
			transparent: false,
		});
		expect(resolveRenderBackground(darkDoc, "transparent")).toEqual({
			doc: darkDoc,
			transparent: true,
		});
	});
});

describe("resolveRenderContentMargin", () => {
	it("frames a document with the render margin unless it declares a padding of its own", () => {
		expect(resolveRenderContentMargin(emptyDoc)).toBe(RENDER_CONTENT_MARGIN);
		expect(
			resolveRenderContentMargin({
				...emptyDoc,
				view: { padding: { top: 8 } },
			}),
		).toBeUndefined();
	});
});
