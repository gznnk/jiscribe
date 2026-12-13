import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { flushFrames } from "../../support/cdpTouch";
import { selectors } from "../../support/selectors";

/**
 * The preview a host forces through the `viewOnly` prop (`?viewOnly` on the
 * harness, and `__setHarnessViewOnly` to flip it live): no chrome at all, not
 * even the exit shown in the preview the toolbar's toggle enters, a press only
 * pans, the wheel zooms, and nothing on the canvas leaves it.
 *
 * The rect comes in through the harness's doc hook, since there is no tool to
 * draw it with; a doc arriving while the host holds the preview keeps it.
 */

const RECT_ID = "view-only-rect";

const docText = JSON.stringify({
	version: 1,
	root: [
		{ id: RECT_ID, type: "rect", x: 400, y: 250, width: 160, height: 100 },
	],
});

/** Loads the one-rect doc and returns the rect's center in content coordinates. */
const loadRect = async (
	canvas: CanvasDriver,
): Promise<{ x: number; y: number }> => {
	await canvas.page.evaluate((text) => {
		const hook = (
			window as unknown as { __setHarnessDoc?: (docText: string) => void }
		).__setHarnessDoc;
		if (!hook) {
			throw new Error(
				"__setHarnessDoc is undefined (harness hook not installed)",
			);
		}
		hook(text);
	}, docText);
	const rect = canvas.objectById(RECT_ID);
	await expect(rect).toHaveCount(1);
	const box = await rect.boundingBox();
	if (!box) {
		throw new Error("the rect has no box");
	}
	return canvas.toContent({
		x: box.x + box.width / 2,
		y: box.y + box.height / 2,
	});
};

/** Flips the harness's `viewOnly` prop, as a host would. */
const setViewOnly = async (
	canvas: CanvasDriver,
	isViewOnly: boolean,
): Promise<void> => {
	await canvas.page.evaluate((value) => {
		const hook = (
			window as unknown as {
				__setHarnessViewOnly?: (isViewOnly: boolean) => void;
			}
		).__setHarnessViewOnly;
		if (!hook) {
			throw new Error(
				"__setHarnessViewOnly is undefined (harness hook not installed)",
			);
		}
		hook(value);
	}, isViewOnly);
};

const expectNoChrome = async (canvas: CanvasDriver): Promise<void> => {
	const page = canvas.page;
	// Unlike the toggle's preview, not even the exit is drawn.
	await expect(page.locator(selectors.toolbar)).toHaveCount(0);
	await expect(page.locator(selectors.previewToggle)).toHaveCount(0);
	await expect(page.locator(selectors.previewExit)).toHaveCount(0);
	await expect(page.locator(selectors.toolbarPill("start"))).toHaveCount(0);
	await expect(page.locator(selectors.toolbarPill("end"))).toHaveCount(0);
	await expect(page.locator(selectors.stencilBar)).toHaveCount(0);
	await expect(page.locator(selectors.stencilLibraryPanel)).toHaveCount(0);
	await expect(page.locator(selectors.propertyPanel)).toHaveCount(0);
	await expect(page.locator(selectors.objectMenu)).toHaveCount(0);
};

/**
 * Records, from before the page's own scripts run, whether the toolbar, the
 * stencil bar or the preview's exit was ever attached. Both added and removed
 * nodes are matched, so one that lived for a single commit is caught even
 * once it is gone again.
 */
const watchForChromeFromLoad = async (canvas: CanvasDriver): Promise<void> => {
	await canvas.page.addInitScript(
		(chromeSelectors) => {
			const harnessWindow = window as unknown as {
				__chromeEverAttached?: boolean;
			};
			harnessWindow.__chromeEverAttached = false;
			const isChrome = (node: Node): boolean =>
				node instanceof Element &&
				chromeSelectors.some(
					(selector) =>
						node.matches(selector) || node.querySelector(selector) !== null,
				);
			new MutationObserver((records) => {
				for (const record of records) {
					// Removed nodes count too: React may take a bar away again within
					// the task that mounted it, before this callback reads the subtree.
					if (
						[...record.addedNodes].some(isChrome) ||
						[...record.removedNodes].some(isChrome)
					) {
						harnessWindow.__chromeEverAttached = true;
					}
				}
			}).observe(document, { childList: true, subtree: true });
		},
		[selectors.toolbar, selectors.stencilBar, selectors.previewExit],
	);
};

test.describe("preview forced by viewOnly", () => {
	test.beforeEach(async ({ canvas }) => {
		await watchForChromeFromLoad(canvas);
		await canvas.goto("?viewOnly");
	});

	test("draws no chrome, not even an exit, from the first commit and across a doc arriving", async ({
		canvas,
	}) => {
		// The mount value seeds the state, so not even the first commit draws a
		// bar for the effect to take away.
		expect(
			await canvas.page.evaluate(
				() =>
					(window as unknown as { __chromeEverAttached?: boolean })
						.__chromeEverAttached,
			),
		).toBe(false);
		await expectNoChrome(canvas);
		await loadRect(canvas);
		await expectNoChrome(canvas);
	});

	test("selects nothing on a click, and pans on a left drag over the rect without moving it", async ({
		canvas,
	}) => {
		const rectCenter = await loadRect(canvas);

		await canvas.clickAt(rectCenter);
		expect(await canvas.selectedObjectIds()).toEqual([]);
		await expect(canvas.page.locator(selectors.control)).toHaveCount(0);

		const worldTransform = await canvas
			.objectById(RECT_ID)
			.getAttribute("transform");
		const baseline = await canvas.readViewBox();
		await canvas.drag(rectCenter, {
			x: rectCenter.x - 100,
			y: rectCenter.y - 60,
		});
		const afterDrag = await canvas.waitForViewToSettle();
		expect(afterDrag.minX).not.toBe(baseline.minX);
		expect(afterDrag.minY).not.toBe(baseline.minY);
		expect(afterDrag.width).toBeCloseTo(baseline.width, 3);

		expect(await canvas.objectById(RECT_ID).getAttribute("transform")).toBe(
			worldTransform,
		);
		expect(await canvas.selectedObjectIds()).toEqual([]);
	});

	test("zooms on a ctrl wheel", async ({ canvas }) => {
		await loadRect(canvas);

		const baseline = await canvas.readViewBox();
		await canvas.wheel({ x: 400, y: 300 }, { deltaY: -200, ctrl: true });
		await expect
			.poll(async () => (await canvas.readViewBox()).width)
			.not.toBeCloseTo(baseline.width, 3);
	});

	test("stays in preview on Escape", async ({ canvas }) => {
		const rectCenter = await loadRect(canvas);

		await canvas.pressEscape();
		await expectNoChrome(canvas);
		await canvas.clickAt(rectCenter);
		expect(await canvas.selectedObjectIds()).toEqual([]);
	});
});

test.describe("viewOnly flipped live", () => {
	test("hides the chrome when turned on, and brings it back when turned off", async ({
		canvas,
	}) => {
		const page = canvas.page;
		await expect(page.locator(selectors.stencilBar)).toBeVisible();

		await setViewOnly(canvas, true);
		await expectNoChrome(canvas);

		await setViewOnly(canvas, false);
		await expect(page.locator(selectors.stencilBar)).toBeVisible();
		await expect(page.locator(selectors.toolbarPill("start"))).toBeVisible();
		await expect(page.locator(selectors.previewToggle)).toHaveAttribute(
			"aria-pressed",
			"false",
		);
	});

	test("lets go of a shape drag held when turned on, putting the shape back and leaving nothing to fling on release", async ({
		canvas,
	}) => {
		const page = canvas.page;
		await loadRect(canvas);
		const rect = canvas.objectById(RECT_ID);
		const startBox = await rect.boundingBox();
		if (!startBox) {
			throw new Error("the rect has no box");
		}
		const grab = {
			x: startBox.x + startBox.width / 2,
			y: startBox.y + startBox.height / 2,
		};
		await page.mouse.move(grab.x, grab.y);
		await page.mouse.down();
		await page.mouse.move(grab.x + 80, grab.y + 40, { steps: 8 });
		// Positive control: the shape really is being dragged.
		await expect
			.poll(async () => (await rect.boundingBox())?.x, {
				message: "the left drag moves the rect",
			})
			.toBeGreaterThan(startBox.x + 40);

		await setViewOnly(canvas, true);
		await expectNoChrome(canvas);
		await expect
			.poll(async () => (await rect.boundingBox())?.x, {
				message: "entering puts the rect back where the drag started",
			})
			.toBeCloseTo(startBox.x, 0);
		const viewBoxAfterFlip = await canvas.readViewBox();

		// Released while still moving: a press the recognizer still held would
		// be a left pan in preview by now, and fling the view on release.
		for (let step = 1; step <= 6; step++) {
			await page.mouse.move(grab.x + 80 - step * 40, grab.y + 40);
			await page.waitForTimeout(16);
		}
		await page.mouse.up();
		// The recognizer takes the release on the next frame: let it run, so a
		// fling it starts is moving before the settle wait's first read.
		await flushFrames(page);

		expect(await canvas.waitForViewToSettle()).toEqual(viewBoxAfterFlip);
		const endBox = await rect.boundingBox();
		expect(endBox?.x).toBeCloseTo(startBox.x, 0);
		expect(endBox?.y).toBeCloseTo(startBox.y, 0);
	});

	test("takes over a toggled preview, and returns to editing rather than to it", async ({
		canvas,
	}) => {
		const page = canvas.page;
		await canvas.enterPreview();
		await expect(page.locator(selectors.previewExit)).toBeVisible();

		await setViewOnly(canvas, true);
		await expectNoChrome(canvas);

		await setViewOnly(canvas, false);
		await expect(page.locator(selectors.previewExit)).toHaveCount(0);
		await expect(page.locator(selectors.stencilBar)).toBeVisible();
		await expect(page.locator(selectors.previewToggle)).toHaveAttribute(
			"aria-pressed",
			"false",
		);
	});
});
