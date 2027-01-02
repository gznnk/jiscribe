import { test, expect } from "../../fixtures";
import type { CanvasDriver, ViewBox } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * The preview the toolbar's toggle enters (`togglePreview`): every chrome goes,
 * the toolbar included, leaving only an exit at the top right, a faint icon
 * that takes the pill look under the pointer; a press only pans and the wheel
 * zooms, and leaving it (the exit or Escape) brings back the chrome as it was.
 *
 * Entering takes the full-width bar and the shape library out of the layout,
 * which moves the canvas origin while the drawing stays put on screen, so
 * points on the rect are worked out from the viewBox (world minus its min, at
 * zoom 1) after every change rather than reused from before it.
 */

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

/** The computed background of a button with no surface drawn. */
const TRANSPARENT = "rgba(0, 0, 0, 0)";

/**
 * The exit's icon opacity, background and the border of its face (the box
 * around the icon), once its fade is over.
 */
const readExitLook = (canvas: CanvasDriver) =>
	canvas.page.locator(selectors.previewExit).evaluate(async (button) => {
		await Promise.all(
			[button, ...button.querySelectorAll("*")].flatMap((element) =>
				element.getAnimations().map((animation) => animation.finished),
			),
		);
		const icon = button.querySelector("svg");
		return {
			iconOpacity: icon ? getComputedStyle(icon).opacity : null,
			background: getComputedStyle(button).backgroundColor,
			faceBorder: button.firstElementChild
				? getComputedStyle(button.firstElementChild).borderTopColor
				: null,
		};
	});

/**
 * Draws the rect, expands the chrome with both sidebars and returns the
 * rect's world center.
 */
const drawRectAndExpand = async (
	canvas: CanvasDriver,
): Promise<{ id: string; worldCenter: { x: number; y: number } }> => {
	const viewBox = await canvas.readViewBox();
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
	test("hides every chrome, the toolbar included, but the exit", async ({
		canvas,
	}) => {
		await drawRectAndExpand(canvas);
		await canvas.enterPreview();

		const page = canvas.page;
		await expect(page.locator(selectors.toolbar)).toHaveCount(0);
		await expect(page.locator(selectors.previewToggle)).toHaveCount(0);
		await expect(page.locator(selectors.previewExit)).toBeVisible();
		await expect(page.locator(selectors.toolbarPill("start"))).toHaveCount(0);
		await expect(page.locator(selectors.toolbarPill("end"))).toHaveCount(0);
		await expect(page.locator(selectors.stencilBar)).toHaveCount(0);
		await expect(page.locator(selectors.stencilLibraryPanel)).toHaveCount(0);
		await expect(page.locator(selectors.propertyPanel)).toHaveCount(0);
		await expect(page.locator(selectors.objectMenu)).toHaveCount(0);
		// The exit carries its action on itself, not on a descendant.
		const previewExit = page.locator(selectors.previewExit);
		await expect(previewExit).toHaveAttribute(
			"data-action",
			"command:togglePreview",
		);
		await expect(previewExit).toHaveAttribute("aria-label", "Exit preview");
	});

	test("shows the exit as a faint icon at rest, and as a pressed toggle in a pill under the pointer", async ({
		canvas,
	}) => {
		await canvas.enterPreview();
		const page = canvas.page;
		const previewExit = page.locator(selectors.previewExit);

		// Away from the exit, which the toggle's press may have left under it.
		await page.mouse.move(200, 450);
		expect(await readExitLook(canvas)).toEqual({
			iconOpacity: "0.25",
			background: TRANSPARENT,
			faceBorder: TRANSPARENT,
		});

		await previewExit.hover();
		const hovered = await readExitLook(canvas);
		expect(hovered.iconOpacity).toBe("1");
		expect(hovered.background).not.toBe(TRANSPARENT);
		expect(hovered.faceBorder).not.toBe(TRANSPARENT);

		await page.mouse.move(200, 450);
		expect(await readExitLook(canvas)).toEqual({
			iconOpacity: "0.25",
			background: TRANSPARENT,
			faceBorder: TRANSPARENT,
		});
	});

	test("shows the exit as a pressed toggle in a pill while it holds keyboard focus", async ({
		canvas,
	}) => {
		await canvas.enterPreview();
		const page = canvas.page;
		const previewExit = page.locator(selectors.previewExit);
		await page.mouse.move(200, 450);

		// Tab, not focus(), so the focus counts as the keyboard's (:focus-visible).
		const isExitFocused = () =>
			previewExit.evaluate((button) => document.activeElement === button);
		for (
			let tabCount = 0;
			tabCount < 10 && !(await isExitFocused());
			tabCount++
		) {
			await page.keyboard.press("Tab");
		}
		expect(await isExitFocused()).toBe(true);

		const focused = await readExitLook(canvas);
		expect(focused.iconOpacity).toBe("1");
		expect(focused.background).not.toBe(TRANSPARENT);
		expect(focused.faceBorder).not.toBe(TRANSPARENT);
	});

	test("hides the stencil bar and both corner pills when entered from the collapsed chrome, and brings them back", async ({
		canvas,
	}) => {
		const page = canvas.page;
		await expect(page.locator(selectors.stencilBar)).toBeVisible();
		await expect(page.locator(selectors.toolbarPill("start"))).toBeVisible();

		await canvas.enterPreview();
		await expect(page.locator(selectors.toolbar)).toHaveCount(0);
		await expect(page.locator(selectors.previewExit)).toBeVisible();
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
		const viewBoxBeforeEntering = await canvas.readViewBox();
		const shiftContent = await canvas.enterPreview();

		// Entering clears the selection the drawing left.
		expect(await canvas.selectedObjectIds()).toEqual([]);
		const rectCenter = shiftContent(
			toContentPoint(worldCenter, viewBoxBeforeEntering),
		);
		// The shift map and the compensated camera agree on where the rect is.
		expect(rectCenter).toEqual(
			toContentPoint(worldCenter, await canvas.readViewBox()),
		);

		await canvas.clickAt(rectCenter);
		expect(await canvas.selectedObjectIds()).toEqual([]);
		await expect(canvas.page.locator(selectors.control)).toHaveCount(0);

		const worldTransform = await canvas
			.objectById(id)
			.getAttribute("transform");

		// Over the background.
		const baseline = await canvas.readViewBox();
		await canvas.drag({ x: 200, y: 450 }, { x: 320, y: 520 });
		const afterBackgroundDrag = await canvas.waitForViewToSettle();
		expect(afterBackgroundDrag.minX).not.toBe(baseline.minX);
		expect(afterBackgroundDrag.minY).not.toBe(baseline.minY);
		expect(afterBackgroundDrag.width).toBeCloseTo(baseline.width, 3);

		// Over the rect, which the pan moved on screen.
		const rectCenterAfterPan = toContentPoint(worldCenter, afterBackgroundDrag);
		await canvas.drag(rectCenterAfterPan, {
			x: rectCenterAfterPan.x - 100,
			y: rectCenterAfterPan.y - 60,
		});
		const afterRectDrag = await canvas.waitForViewToSettle();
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

		const baseline = await canvas.readViewBox();
		await canvas.wheel({ x: 400, y: 300 }, { deltaY: -200, ctrl: true });
		await expect
			.poll(async () => (await canvas.readViewBox()).width)
			.not.toBeCloseTo(baseline.width, 3);
	});

	test("lets no press reach the rect, showing grab over it and the background, and grabbing while a drag is held", async ({
		canvas,
	}) => {
		const { id, worldCenter } = await drawRectAndExpand(canvas);
		await canvas.enterPreview();

		const rectCenter = toContentPoint(worldCenter, await canvas.readViewBox());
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

	test("comes back expanded with both sidebars on Escape, and again through the exit", async ({
		canvas,
	}) => {
		await drawRectAndExpand(canvas);
		const page = canvas.page;
		const expectExpandedChrome = async () => {
			await expect(page.locator(selectors.previewExit)).toHaveCount(0);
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
		await expect(page.locator(selectors.previewExit)).toBeVisible();
		await canvas.exitPreview();
		await expectExpandedChrome();
	});

	test("stays in preview on Escape while the button is held, and leaves on Escape once it is let go", async ({
		canvas,
	}) => {
		await drawRectAndExpand(canvas);
		await canvas.enterPreview();
		const page = canvas.page;

		const background = canvas.toScreen({ x: 200, y: 450 });
		await page.mouse.move(background.x, background.y);
		await page.mouse.down();
		try {
			await canvas.pressEscape();
			await expect(page.locator(selectors.previewExit)).toBeVisible();
		} finally {
			await page.mouse.up();
		}

		await canvas.pressEscape();
		await expect(page.locator(selectors.previewExit)).toHaveCount(0);
	});
});
