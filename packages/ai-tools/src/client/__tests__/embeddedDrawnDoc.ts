import { createDocOps, type CanvasDoc } from "@jiscribe/doc";

/**
 * A drawn document holding `rect-1` on the main canvas and `canvas-1` beside
 * it, with `rect-2` inside that canvas's own document
 */
export const createEmbeddedDrawnDoc = (): CanvasDoc => {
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
	return doc;
};

/** A drawn document holding nothing, for the tests that name no embedded object */
export const EMPTY_DOC: CanvasDoc = { version: 1, root: [] };
