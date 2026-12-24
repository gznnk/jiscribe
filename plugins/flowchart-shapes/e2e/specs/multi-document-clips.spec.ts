import { test, expect } from "@jiscribe/canvas-sdk/testing/e2e";

/** A `canvas` object holding one multi-document, drawn small in its frame. */
const DOC_TEXT = JSON.stringify({
	version: 1,
	root: [
		{
			id: "frame",
			type: "canvas",
			x: 300,
			y: 200,
			width: 200,
			height: 120,
			doc: {
				version: 1,
				root: [
					{
						id: "stack",
						type: "multiDocument",
						x: 0,
						y: 0,
						width: 400,
						height: 240,
					},
				],
			},
		},
	],
});

/**
 * An SVG id is global to the page, and opening a `canvas` object draws what it holds a
 * second time. Each drawing's sheets have to be cut by the clips drawn with them, which
 * during a resize have another size than the other drawing's.
 */
test("a multi-document drawn twice is cut by the clips of its own drawing", async ({
	canvas,
}) => {
	const { page } = canvas;
	await page.evaluate((docText) => {
		(
			window as unknown as { __setHarnessDoc: (docText: string) => void }
		).__setHarnessDoc(docText);
	}, DOC_TEXT);
	await expect(page.locator('[data-id="stack"]')).toHaveCount(1);
	const frameCenter = canvas.toScreen({ x: 400, y: 260 });
	await page.mouse.dblclick(frameCenter.x, frameCenter.y);
	await expect(page.locator('[data-canvas-screen="opened"]')).toHaveCount(1);

	const clips = await page.evaluate(() => {
		const drawnIds = [
			...document.querySelectorAll("clipPath[id*=multiDocument]"),
		].map(({ id }) => id);
		const foreignReferences = [
			...document.querySelectorAll('[clip-path*="multiDocument"]'),
		].filter((clipped) => {
			const id = clipped.getAttribute("clip-path")!.slice("url(#".length, -1);
			const drawing = document
				.getElementById(id)
				?.closest("defs")?.parentElement;
			return drawing?.contains(clipped) !== true;
		});
		return { drawnIds, foreignReferenceCount: foreignReferences.length };
	});
	// Two clips to a drawing: in the frame under the opened screen, and on it.
	expect(clips.drawnIds).toHaveLength(4);
	expect(new Set(clips.drawnIds).size).toBe(4);
	expect(clips.foreignReferenceCount).toBe(0);
});
