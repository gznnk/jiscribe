import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * Space held pans: a left drag that starts anywhere in the viewport, a shape
 * included, moves the view and nothing else (usePanKeyHold, isPanKeyPan). While
 * Space is held every element there but a menu shows `grab` over its own
 * cursor, the drag shows `grabbing`, and letting go brings each element's own
 * back. A text edit keeps Space as a typed space.
 */

/** Computed cursor of the element at a content point. */
const cursorAt = (canvas: CanvasDriver, point: { x: number; y: number }) => {
	const screen = canvas.toScreen(point);
	return canvas.page.evaluate(({ x, y }) => {
		const element = document.elementFromPoint(x, y);
		return element ? getComputedStyle(element).cursor : null;
	}, screen);
};

const RECT_CENTER = { x: 500, y: 300 };
const BACKGROUND = { x: 200, y: 500 };

const drawRect = (canvas: CanvasDriver) =>
	canvas.drawShape("Rectangle", { x: 420, y: 250 }, { x: 580, y: 350 });

test.describe("Space pan", () => {
	test("pans on a left drag that starts on a shape, moving and selecting nothing", async ({
		canvas,
	}) => {
		const id = await drawRect(canvas);
		await canvas.deselect();
		const page = canvas.page;
		const transformBefore = await canvas
			.objectById(id)
			.getAttribute("transform");
		const viewBoxBefore = await canvas.readViewBox();

		await page.keyboard.down("Space");
		try {
			await expect.poll(() => cursorAt(canvas, RECT_CENTER)).toBe("grab");
			expect(await cursorAt(canvas, BACKGROUND)).toBe("grab");

			const from = canvas.toScreen(RECT_CENTER);
			await page.mouse.move(from.x, from.y);
			await page.mouse.down();
			await page.mouse.move(from.x - 120, from.y - 80, { steps: 10 });
			try {
				await expect
					.poll(() =>
						cursorAt(canvas, { x: RECT_CENTER.x - 120, y: RECT_CENTER.y - 80 }),
					)
					.toBe("grabbing");
			} finally {
				await page.mouse.up();
			}
		} finally {
			await page.keyboard.up("Space");
		}

		const viewBoxAfter = await canvas.waitForViewToSettle();
		expect(viewBoxAfter.minX).toBeGreaterThan(viewBoxBefore.minX);
		expect(viewBoxAfter.minY).toBeGreaterThan(viewBoxBefore.minY);
		expect(await canvas.objectById(id).getAttribute("transform")).toBe(
			transformBefore,
		);
		expect(await canvas.selectedObjectIds()).toEqual([]);
	});

	test("shows grab over a handle that names its own cursor, and gives it back once Space is let go", async ({
		canvas,
	}) => {
		await drawRect(canvas);
		const page = canvas.page;
		const handleBox = await page
			.locator('[data-action="resize:rightCenter"]')
			.first()
			.boundingBox();
		if (!handleBox) {
			throw new Error("the resize handle is not laid out");
		}
		const handle = canvas.toContent({
			x: handleBox.x + handleBox.width / 2,
			y: handleBox.y + handleBox.height / 2,
		});
		expect(await cursorAt(canvas, handle)).toBe("ew-resize");

		await page.keyboard.down("Space");
		try {
			await expect.poll(() => cursorAt(canvas, handle)).toBe("grab");
			expect(await cursorAt(canvas, RECT_CENTER)).toBe("grab");
			// A menu, where Space pans nothing, keeps what it shows without it.
			expect(
				await page
					.locator(selectors.stencilBar)
					.evaluate((element) => getComputedStyle(element).cursor),
			).toBe("auto");
		} finally {
			await page.keyboard.up("Space");
		}

		await expect.poll(() => cursorAt(canvas, handle)).toBe("ew-resize");
		expect(await cursorAt(canvas, RECT_CENTER)).toBe("auto");
		expect(await cursorAt(canvas, BACKGROUND)).toBe("auto");
	});

	test("types a space into a text edit instead of panning", async ({
		canvas,
	}) => {
		await drawRect(canvas);
		await canvas.typeTextAt(RECT_CENTER, "a b");

		await expect.poll(() => canvas.textEditorText()).toBe("a b");
	});
});
