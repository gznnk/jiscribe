import { createDocOps, type CanvasDoc, type ObjectDoc } from "@jiscribe/doc";

/**
 * A drawn document holding `rect-1` on the outer canvas and two canvas objects
 * beside it, with `rect-2` inside the document of `canvas-1` and `rect-3` inside
 * that of `canvas-2`
 */
export const createNestedDrawnDoc = (): CanvasDoc => {
	const docOps = createDocOps();
	const doc: CanvasDoc = { version: 1, root: [] };
	docOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 100 });
	docOps.addObject(doc, "canvas", { x: 200, y: 0, width: 400, height: 300 });
	docOps.addObject(
		doc,
		"rect",
		{ x: 0, y: 0, width: 100, height: 100 },
		"canvas-1",
	);
	docOps.addObject(doc, "canvas", { x: 700, y: 0, width: 400, height: 300 });
	docOps.addObject(
		doc,
		"rect",
		{ x: 0, y: 0, width: 100, height: 100 },
		"canvas-2",
	);
	return doc;
};

/** A drawn document holding nothing, for the tests that name no nested object */
export const EMPTY_DOC: CanvasDoc = { version: 1, root: [] };

/** A page document on screen: the page `body` with the paragraphs `intro` and `closing` */
export const PAGE_DOC: CanvasDoc = {
	version: 1,
	root: [
		{
			id: "body",
			type: "page",
			children: [
				{ id: "intro", type: "paragraph", text: "First words" },
				{ id: "closing", type: "paragraph", text: "Last words" },
			],
		} as ObjectDoc,
	],
};
