import type { CanvasDoc } from "@jiscribe/doc";
import {
	insertPngTextChunk,
	PNG_SOURCE_KEYWORD,
	readPngTextChunk,
} from "@jiscribe/doc/png-source";
import { extractCanvasSourceFromSvgText } from "@jiscribe/doc/svg-source";
import { describe, expect, it } from "vitest";

import {
	BLANK_PNG,
	EMBEDDED_DOC_TEXT,
	svgTextWithDoc,
} from "../../__tests__/docImageFixtures";
import { embedDocSource } from "../embedDocSource";

const doc = JSON.parse(EMBEDDED_DOC_TEXT) as CanvasDoc;
const drawnDocText = JSON.stringify({ ...doc, background: "#ffffff" });

describe("embedDocSource", () => {
	it("replaces the document the page embedded in a PNG, leaving the rest of the file alone", () => {
		const drawn = Buffer.from(
			insertPngTextChunk(BLANK_PNG, PNG_SOURCE_KEYWORD, drawnDocText),
		);
		const embedded = embedDocSource(drawn, "png", doc);
		expect(readPngTextChunk(embedded, PNG_SOURCE_KEYWORD)).toBe(
			JSON.stringify(doc),
		);
		expect(embedded).toEqual(
			Buffer.from(
				insertPngTextChunk(BLANK_PNG, PNG_SOURCE_KEYWORD, JSON.stringify(doc)),
			),
		);
	});

	it("replaces the document the page embedded in an SVG, leaving the drawing alone", () => {
		const drawn = Buffer.from(svgTextWithDoc(drawnDocText), "utf8");
		const embedded = embedDocSource(drawn, "svg", doc).toString("utf8");
		expect(extractCanvasSourceFromSvgText(embedded)).toBe(JSON.stringify(doc));
		expect(embedded).toBe(svgTextWithDoc(JSON.stringify(doc)));
	});

	it("throws for an SVG with no source element instead of handing back one that would not reopen", () => {
		const drawn = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
		expect(() => embedDocSource(drawn, "svg", doc)).toThrow(
			/no jiscribe:source element/,
		);
	});

	it("throws for bytes that are not a PNG", () => {
		expect(() => embedDocSource(Buffer.from("nope"), "png", doc)).toThrow(
			/Not a PNG/,
		);
	});
});
