import type { Page } from "@playwright/test";

const DOC_WITH_CANVAS_TEXT = JSON.stringify({
	version: 1,
	root: [
		{
			id: "frame",
			type: "canvas",
			x: 300,
			y: 200,
			width: 200,
			height: 200,
			doc: { version: 1, root: [] },
		},
	],
});

/** Where to double-click to open it, in content coordinates. */
export const DOC_WITH_CANVAS_FRAME_CENTER = { x: 400, y: 300 };

/** Loads a document holding one empty `canvas` object, `frame`, into the harness. */
export const loadDocWithCanvas = async (page: Page): Promise<void> => {
	await page.evaluate((text) => {
		(
			window as unknown as { __setHarnessDoc: (docText: string) => void }
		).__setHarnessDoc(text);
	}, DOC_WITH_CANVAS_TEXT);
};
