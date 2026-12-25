import { Canvas, darkCanvasTheme, lightCanvasTheme } from "@jiscribe/canvas";
import type { CanvasDoc } from "@jiscribe/canvas";
import { createCanvasParser } from "@jiscribe/doc";
import { useState } from "react";

// This example ships no plugin, so the default parser (every built-in type) is enough.
const canvasParser = createCanvasParser();

// One paragraph of every kind, a run of every style, and a block of a type no page knows.
const pageBlocks = [
	{
		id: "title",
		type: "paragraph",
		kind: "title",
		text: "A page of text",
	},
	{
		id: "intro",
		type: "paragraph",
		text: "A file holds either a drawing or one page like this one. The page is a list of paragraphs, and the kind of each sets its size, its weight and the space above it.",
	},
	{
		id: "kinds",
		type: "paragraph",
		kind: "heading1",
		text: "Kinds of paragraphs",
	},
	{
		id: "headings",
		type: "paragraph",
		kind: "heading2",
		text: "Headings",
	},
	{
		id: "headings-text",
		type: "paragraph",
		text: "There are three levels under the title.",
	},
	{
		id: "heading-numbers",
		type: "paragraph",
		kind: "heading3",
		text: "Their numbers",
	},
	{
		id: "heading-numbers-text",
		type: "paragraph",
		text: "They are worked out on screen. The file says only that it wants them.",
	},
	{
		id: "lists",
		type: "paragraph",
		kind: "heading2",
		text: "Lists",
	},
	{
		id: "bullet-1",
		type: "paragraph",
		kind: "bullet",
		text: "A mark for the first level",
	},
	{
		id: "bullet-2",
		type: "paragraph",
		kind: "bullet",
		listLevel: 1,
		text: "Another for the second",
	},
	{
		id: "bullet-3",
		type: "paragraph",
		kind: "bullet",
		listLevel: 2,
		text: "And one for the third",
	},
	{
		id: "numbered-1",
		type: "paragraph",
		kind: "numbered",
		text: "Numbers on the first level",
	},
	{
		id: "numbered-2",
		type: "paragraph",
		kind: "numbered",
		listLevel: 1,
		text: "Letters on the second",
	},
	{
		id: "numbered-3",
		type: "paragraph",
		kind: "numbered",
		listLevel: 2,
		text: "Roman numerals on the third",
	},
	{
		id: "numbered-4",
		type: "paragraph",
		kind: "numbered",
		text: "Each level goes on counting after the ones inside it",
	},
	{
		id: "quote-and-code",
		type: "paragraph",
		kind: "heading2",
		text: "Quotes and code",
	},
	{
		id: "quote",
		type: "paragraph",
		kind: "quote",
		text: "A quote has a line beside it and is set a little fainter.",
	},
	{
		id: "code",
		type: "paragraph",
		kind: "code",
		text: 'const result = canvasParser.parse(sourceText);\nif (result.kind === "ok") {\n  setDoc(result.doc);\n}',
	},
	{
		id: "runs",
		type: "paragraph",
		kind: "heading1",
		text: "Styles inside a paragraph",
	},
	{
		id: "runs-text",
		type: "paragraph",
		text: [
			{ text: "Any part of the text can be " },
			{ text: "bold", fontWeight: "bold" },
			{ text: ", " },
			{ text: "italic", fontStyle: "italic" },
			{ text: ", " },
			{ text: "struck through", textDecoration: "line-through" },
			{ text: ", " },
			{ text: "code", code: true },
			{ text: ", " },
			// Seen through, so that the text stays legible in either theme.
			{ text: "highlighted", highlight: "#facc1566" },
			{ text: ", " },
			{ text: "in a color of its own", fontColor: "#14b8a6" },
			{ text: " or " },
			{ text: "a link", link: "https://github.com/gznnk/jiscribe" },
			{ text: "." },
		],
	},
	{
		id: "unknown",
		type: "paragraph",
		kind: "heading1",
		text: "Types this page does not know",
	},
	{
		id: "unknown-text",
		type: "paragraph",
		text: "A block of another type stays in the file as it is. The page shows where it stands and names its type.",
	},
	{
		id: "sales",
		type: "chart",
		series: [3, 5, 4],
	},
];

const buildPageDoc = (): CanvasDoc => {
	const result = canvasParser.parse(
		JSON.stringify({
			version: 1,
			root: [
				{
					id: "page",
					type: "page",
					headingNumbers: true,
					children: pageBlocks,
				},
			],
		}),
	);
	if (result.kind !== "ok") {
		throw new Error(`invalid page doc: ${result.kind}`);
	}
	return result.doc;
};

const pageDoc = buildPageDoc();

/**
 * Page document example: a file that holds a page of text instead of a drawing. The host
 * does nothing special for it. Canvas sees from the document which of the two it is and
 * shows it as such, and the theme prop colors both.
 */
export function PageDocumentExample() {
	const [theme, setTheme] = useState(darkCanvasTheme);
	const isDark = theme === darkCanvasTheme;

	return (
		<div style={{ position: "relative", width: "100%", height: "100%" }}>
			<Canvas doc={pageDoc} theme={theme} />
			<button
				type="button"
				onClick={() => setTheme(isDark ? lightCanvasTheme : darkCanvasTheme)}
				style={{
					position: "absolute",
					right: 24,
					bottom: 12,
					padding: "4px 10px",
					cursor: "pointer",
				}}
			>
				{isDark ? "Light" : "Dark"}
			</button>
		</div>
	);
}
