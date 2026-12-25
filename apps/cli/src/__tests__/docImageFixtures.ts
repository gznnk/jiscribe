import { writeFileSync } from "node:fs";

import { insertPngTextChunk, PNG_SOURCE_KEYWORD } from "@jiscribe/doc";

/** A 1x1 transparent PNG (real encoder output) carrying no text chunk. */
export const BLANK_PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

/** A valid document whose text needs both UTF-8 and XML escaping to survive an embedding. */
export const EMBEDDED_DOC_TEXT = JSON.stringify({
	version: 1,
	root: [
		{
			id: "box",
			type: "rect",
			x: 40,
			y: 40,
			width: 160,
			height: 80,
			text: "図 <A> & B",
		},
	],
});

/** A valid page document: one page holding a heading and a paragraph. */
export const PAGE_DOC_TEXT = JSON.stringify({
	version: 1,
	root: [
		{
			id: "body",
			type: "page",
			children: [
				{ id: "p1", type: "paragraph", kind: "heading1", text: "はじめに" },
				{ id: "p2", type: "paragraph", text: "本文" },
			],
		},
	],
});

/**
 * Writes a PNG with `docText` embedded the way the canvas embeds a document.
 *
 * @param path - File to write, replacing one already there
 * @param docText - Stored verbatim in the `jiscribe` iTXt chunk; need not be a valid document
 */
export const writePngWithDoc = (path: string, docText: string): void => {
	writeFileSync(
		path,
		insertPngTextChunk(BLANK_PNG, PNG_SOURCE_KEYWORD, docText),
	);
};

/**
 * The text of an SVG carrying `docText` in the element the canvas's export writes.
 *
 * @param docText - XML-escaped into the `jiscribe:source` element; need not be a valid document
 */
export const svgTextWithDoc = (docText: string): string => {
	const escapedDocText = docText
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
	return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><metadata><jiscribe:source xmlns:jiscribe="https://jiscribe.dev/ns/canvas" data-jiscribe-version="1">${escapedDocText}</jiscribe:source></metadata><rect width="1" height="1"/></svg>`;
};
