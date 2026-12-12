import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * The preview the toolbar's toggle enters (`togglePreview`): every chrome but
 * the exit pill goes, a press only pans and the wheel zooms, and leaving it
 * (the pill or Escape) brings back the chrome as it was.
 *
 * Entering takes the full-width bar and the shape library out of the layout,
 * which moves the canvas origin while the drawing stays put on screen, so
 * points on the rect are worked out from the viewBox (world minus its min, at
 * zoom 1) after every change rather than reused from before it.
 */

type ViewBox = { minX: number; minY: number; width: number; height: number };

function parseViewBox(raw: string | null): ViewBox {
	if (!raw) {
		throw new Error("cannot read the viewBox");
	}
	const [minX, minY, width, height] = raw.trim().split(/\s+/).map(Number);
	return { minX, minY, width, height };
}

const readViewBox = async (canvas: CanvasDriver): Promise<ViewBox> =>
	parseViewBox(await canvas.getViewBox());

/**
 * Waits for a fling to come to rest: a left drag in preview is released with
 * speed, and the view keeps moving for a while after it.
 */
const waitForViewToSettle = async (canvas: CanvasDriver): Promise<ViewBox> => {
	await expect
		.poll(
			async () => {
				const first = await canvas.getViewBox();
				await canvas.page.waitForTimeout(150);
				return (await canvas.getViewBox()) === first;
			},
			{ timeout: 10000, message: "the view comes to rest" },
		)
		.toBe(true);
	return readViewBox(canvas);
};

/** Content point of a world point, under the current viewBox at zoom 1. */
const toContentPoint = (
	world: { x: number; y: number },
	viewBox: ViewBox,
): { x: number; y: number } => ({
	x: world.x - viewBox.minX,
	y: world.y - viewBox.minY,
});

/** Computed cursor of the element at a content point. */
const cursorAt = (canvas: CanvasDriver, point: { x: number; y: number }) => {
	const screen = canvas.toScreen(point);
	return canvas.page.evaluate(({ x, y }) => {
		const element = document.elementFromPoint(x, y);
		return element ? getComputedStyle(element).cursor : null;
	}, screen);
};

/**
 * Draws the rect, expands the chrome with both sidebars and returns the
 * rect's world center.
 */
const drawRectAndExpand = async (
	canvas: CanvasDriver,
): Promise<{ id: string; worldCenter: { x: number; y: number } }> => {
	const viewBox = await readViewBox(canvas);
	const id = await canvas.drawShape(
		"Rectangle",
		{ x: 420, y: 250 },
		{ x: 580, y: 350 },
	);
	await canvas.toggleSidebars();
	await expect(
		canvas.page.locator(selectors.stencilLibraryPanel),
	).toBeVisible();
	await expect(canvas.page.locator(selectors.propertyPanel)).toBeVisible();
	return {
		id,
		worldCenter: { x: 500 + viewBox.minX, y: 300 + viewBox.minY },
	};
};

test.describe("preview mode", () => {
	test("hides every chrome but the pressed exit pill", async ({ canvas }) => {
		await drawRectAndExpand(canvas);
		await canvas.enterPreview();

		const page = canvas.page;
		// The pill carries the bar's data-kind / data-id, so it is the one match.
		await expect(page.locator(selectors.toolbar)).toHaveCount(1);
		await expect(page.locator(selectors.previewPill)).toBeVisible();
		await expect(page.locator(selectors.toolbarPill("start"))).toHaveCount(0);
		await expect(page.locator(selectors.toolbarPill("end"))).toHaveCount(0);
		await expect(page.locator(selectors.stencilBar)).toHaveCount(0);
		await expect(page.locator(selectors.stencilLibraryPanel)).toHaveCount(0);
		await expect(page.locator(selectors.propertyPanel)).toHaveCount(0);
		await expect(page.locator(selectors.objectMenu)).toHaveCount(0);
		const pillActions = await page
			.locator(`${selectors.previewPill} [data-action]`)
			.evaluateAll((items) =>
				items.map((item) => item.getAttribute("data-action")),
			);
		expect(pillActions).toEqual(["command:togglePreview"]);
		await expect(page.locator(selectors.previewToggle)).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	});

	test("hides the stencil bar and both corner pills when entered from the collapsed chrome, and brings them back", async ({
		canvas,
	}) => {
		const page = canvas.page;
		await expect(page.locator(selectors.stencilBar)).toBeVisible();
		await expect(page.locator(selectors.toolbarPill("start"))).toBeVisible();

		await canvas.enterPreview();
		await expect(page.locator(selectors.toolbar)).toHaveCount(1);
		await expect(page.locator(selectors.previewPill)).toBeVisible();
		await expect(page.locator(selectors.stencilBar)).toHaveCount(0);
		await expect(page.locator(selectors.toolbarPill("start"))).toHaveCount(0);
		await expect(page.locator(selectors.toolbarPill("end"))).toHaveCount(0);

		await canvas.exitPreview();
		await expect(page.locator(selectors.stencilBar)).toBeVisible();
		await expect(page.locator(selectors.toolbarPill("start"))).toBeVisible();
		await expect(page.locator(selectors.toolbarPill("end"))).toBeVisible();
		await expect(page.locator(selectors.sidebarsToggle)).toHaveAttribute(
			"aria-expanded",
			"false",
		);
	});

	test("selects nothing on a click, and pans on a left drag over the background and over the rect", async ({
		canvas,
	}) => {
		const { id, worldCenter } = await drawRectAndExpand(canvas);
		const viewBoxBeforeEntering = await readViewBox(canvas);
		const shiftContent = await canvas.enterPreview();

		// Entering clears the selection the drawing left.
		expect(await canvas.selectedObjectIds()).toEqual([]);
		const rectCenter = shiftContent(
			toContentPoint(worldCenter, viewBoxBeforeEntering),
		);
		// The shift map and the compensated camera agree on where the rect is.
		expect(rectCenter).toEqual(
			toContentPoint(worldCenter, await readViewBox(canvas)),
		);

		await canvas.clickAt(rectCenter);
		expect(await canvas.selectedObjectIds()).toEqual([]);
		await expect(canvas.page.locator(selectors.control)).toHaveCount(0);

		const worldTransform = await canvas
			.objectById(id)
			.getAttribute("transform");

		// Over the background.
		const baseline = await readViewBox(canvas);
		await canvas.drag({ x: 200, y: 450 }, { x: 320, y: 520 });
		const afterBackgroundDrag = await waitForViewToSettle(canvas);
		expect(afterBackgroundDrag.minX).not.toBe(baseline.minX);
		expect(afterBackgroundDrag.minY).not.toBe(baseline.minY);
		expect(afterBackgroundDrag.width).toBeCloseTo(baseline.width, 3);

		// Over the rect, which the pan moved on screen.
		const rectCenterAfterPan = toContentPoint(worldCenter, afterBackgroundDrag);
		await canvas.drag(rectCenterAfterPan, {
			x: rectCenterAfterPan.x - 100,
			y: rectCenterAfterPan.y - 60,
		});
		const afterRectDrag = await waitForViewToSettle(canvas);
		expect(afterRectDrag.minX).not.toBe(afterBackgroundDrag.minX);
		expect(afterRectDrag.minY).not.toBe(afterBackgroundDrag.minY);

		expect(await canvas.objectById(id).getAttribute("transform")).toBe(
			worldTransform,
		);
		expect(await canvas.selectedObjectIds()).toEqual([]);
	});

	test("zooms on a ctrl wheel", async ({ canvas }) => {
		await drawRectAndExpand(canvas);
		await canvas.enterPreview();

		const baseline = await readViewBox(canvas);
		await canvas.wheel({ x: 400, y: 300 }, { deltaY: -200, ctrl: true });
		await expect
			.poll(async () => (await readViewBox(canvas)).width)
			.not.toBeCloseTo(baseline.width, 3);
	});

	test("lets no press reach the rect, showing grab over it and the background, and grabbing while a drag is held", async ({
		canvas,
	}) => {
		const { id, worldCenter } = await drawRectAndExpand(canvas);
		await canvas.enterPreview();

		const rectCenter = toContentPoint(worldCenter, await readViewBox(canvas));
		// The content is pointer-inert, so what lies under the rect is the
		// viewport's, not the shape's.
		const rectScreen = canvas.toScreen(rectCenter);
		const isOverShape = await canvas
			.objectById(id)
			.evaluate((shape, { x, y }) => {
				const element = document.elementFromPoint(x, y);
				return element !== null && shape.contains(element);
			}, rectScreen);
		expect(isOverShape).toBe(false);
		const background = { x: 200, y: 450 };
		expect(await cursorAt(canvas, rectCenter)).toBe("grab");
		expect(await cursorAt(canvas, background)).toBe("grab");

		const from = canvas.toScreen(rectCenter);
		await canvas.page.mouse.move(from.x, from.y);
		await canvas.page.mouse.down();
		await canvas.page.mouse.move(from.x + 80, from.y + 40, { steps: 10 });
		try {
			await expect
				.poll(() =>
					cursorAt(canvas, { x: rectCenter.x + 80, y: rectCenter.y + 40 }),
				)
				.toBe("grabbing");
		} finally {
			await canvas.page.mouse.up();
		}
	});

	test("comes back expanded with both sidebars on Escape, and again through the pill", async ({
		canvas,
	}) => {
		await drawRectAndExpand(canvas);
		const page = canvas.page;
		const expectExpandedChrome = async () => {
			await expect(page.locator(selectors.previewPill)).toHaveCount(0);
			await expect(page.locator(selectors.sidebarsToggle)).toHaveAttribute(
				"aria-expanded",
				"true",
			);
			await expect(page.locator(selectors.stencilLibraryPanel)).toBeVisible();
			await expect(page.locator(selectors.propertyPanel)).toBeVisible();
			await expect(page.locator(selectors.previewToggle)).toHaveAttribute(
				"aria-pressed",
				"false",
			);
		};

		await canvas.enterPreview();
		await canvas.pressEscape();
		await expectExpandedChrome();

		await canvas.enterPreview();
		await expect(page.locator(selectors.previewPill)).toBeVisible();
		await canvas.exitPreview();
		await expectExpandedChrome();
	});
});
