// How a page draws a document it is about to photograph: mounted twice, each
// mount waited out for its fonts and its images. Shared by the two pages that
// draw a document into an image — the CLI's render harness and jiscribe-mcp's
// drawer — so they draw the same picture of the same document.
//
// It runs in the browser, and the CLI's Node side reads the deadline from here
// too, so nothing in this module may import anything: no node:* (the pages are
// browser bundles), no canvas (the Node side stays headless).

/**
 * How long a mount waits for its images before it is photographed anyway, in
 * milliseconds. Past it, an image still loading is drawn as a placeholder
 * rather than the draw hanging.
 */
export const IMAGE_SETTLE_DEADLINE_MS = 10_000;

const nextFrame = (): Promise<void> =>
	new Promise((resolve) => {
		requestAnimationFrame(() => {
			resolve();
		});
	});

/**
 * Waits until no image shape under `scope` is still waiting for its file, up to
 * {@link IMAGE_SETTLE_DEADLINE_MS}.
 *
 * The canvas marks each image's group with `data-image-status`, `loading` until
 * the host's `resolveImage` has settled either way and the bytes it handed over
 * have been decoded (or found not to be an image). That attribute is all there
 * is to count with: `data-image-src` is written only on the image element a
 * settled group draws, so a group still loading cannot say which file it waits
 * for.
 *
 * @param scope Where to look: the page's `document`, or the container one
 *   canvas is mounted in when other canvases on the page have images of their
 *   own
 * @returns How many image shapes were still `loading` at the deadline; 0 when
 *   every one settled
 */
const waitForDocImages = async (scope: ParentNode): Promise<number> => {
	const startedAt = performance.now();
	while (
		scope.querySelector('[data-image-status="loading"]') !== null &&
		performance.now() - startedAt < IMAGE_SETTLE_DEADLINE_MS
	) {
		await nextFrame();
	}
	return scope.querySelectorAll('[data-image-status="loading"]').length;
};

/**
 * Waits until a mounted drawing has stopped changing: two frames for React to
 * commit and the browser to lay out, then the font loads that layout kicked
 * off, the images, and a frame, fonts and a frame again for the relayout the
 * arriving faces cause.
 *
 * Fonts are fetched per unicode-range as text needs them, so nothing is pending
 * until something has been drawn: `document.fonts.ready` before the first paint
 * resolves at once and means nothing.
 *
 * @param scope Where to look for images still loading ({@link waitForDocImages})
 * @returns How many images were still loading when the wait for them gave up
 */
const settleDrawing = async (scope: ParentNode): Promise<number> => {
	await nextFrame();
	await nextFrame();
	await document.fonts.ready;
	const unsettledImageCount = await waitForDocImages(scope);
	await nextFrame();
	await document.fonts.ready;
	await nextFrame();
	return unsettledImageCount;
};

/**
 * Mounts a document twice, settling each mount, and hands back the second.
 *
 * A box sized from its content is measured while the canvas renders, and on
 * the first pass the Japanese faces have not arrived yet: the first mount is
 * what makes the browser fetch them, the second is measured with them present.
 *
 * @param mountDoc Mounts the document on a fresh canvas (a new `key`, so no
 *   camera or selection carries over) and resolves with its handle
 * @param scope Where the canvas is mounted, for the image wait
 *   ({@link waitForDocImages})
 * @returns The second mount's handle, the one to photograph, and how many of
 *   its images were still loading at the deadline (drawn as placeholders)
 */
export const mountSettledDoc = async <Handle>(
	mountDoc: () => Promise<Handle>,
	scope: ParentNode,
): Promise<{ handle: Handle; unsettledImageCount: number }> => {
	await mountDoc();
	await settleDrawing(scope);
	const handle = await mountDoc();
	const unsettledImageCount = await settleDrawing(scope);
	return { handle, unsettledImageCount };
};
