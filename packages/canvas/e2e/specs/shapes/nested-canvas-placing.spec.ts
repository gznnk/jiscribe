import type { CanvasDoc, NestedCanvasDoc } from "@jiscribe/doc";

import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * Placing an empty `canvas` object as any shape is placed, and that it is offered
 * nowhere while a person is inside one.
 */

const FRAME_START = { x: 300, y: 100 };
const FRAME_END = { x: 700, y: 400 };
/** On the frame, clear of the rect drawn in it. */
const ON_FRAME = { x: 650, y: 350 };

const expectInside = (canvas: CanvasDriver): Promise<void> =>
	expect(canvas.page.locator(selectors.outerDocument)).toHaveCount(1);

const expectOutside = (canvas: CanvasDriver): Promise<void> =>
	expect(canvas.page.locator(selectors.outerDocument)).toHaveCount(0);

/** The page's color, that of the harness's theme (darkCanvasTheme's canvasBg). */
const PAGE_COLOR = "rgb(30, 30, 30)";

/** WCAG contrast ratio of two opaque `rgb(r, g, b)` colors. */
const contrastOf = (color: string, otherColor: string): number => {
	const luminanceOf = (rgb: string): number => {
		const [r, g, b] = rgb.match(/\d+/g)!.map((channel) => {
			const value = Number(channel) / 255;
			return value <= 0.04045
				? value / 12.92
				: ((value + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
	};
	const [darker, lighter] = [luminanceOf(color), luminanceOf(otherColor)].sort(
		(a, b) => a - b,
	);
	return (lighter! + 0.05) / (darker! + 0.05);
};

/** The one object a saved document holds, taken for a `canvas` object. */
const onlyFrameOf = (doc: CanvasDoc): NestedCanvasDoc => {
	expect(doc.root).toHaveLength(1);
	expect(doc.root[0]!.type).toBe("canvas");
	return doc.root[0] as NestedCanvasDoc;
};

test.describe("placing a canvas object", () => {
	test("a frame drawn by dragging is entered, and a rect drawn in it is saved in it", async ({
		canvas,
	}) => {
		await canvas.drawShape("Canvas", FRAME_START, FRAME_END);
		const drawnFrame = {
			x: FRAME_START.x,
			y: FRAME_START.y,
			width: FRAME_END.x - FRAME_START.x,
			height: FRAME_END.y - FRAME_START.y,
		};
		const emptyFrame = onlyFrameOf(await canvas.savedDoc());
		expect(emptyFrame).toMatchObject(drawnFrame);
		expect(emptyFrame.doc.root).toEqual([]);

		await canvas.doubleClickAt(ON_FRAME);
		await expectInside(canvas);
		const rectId = await canvas.drawShape(
			"Rectangle",
			{ x: 350, y: 150 },
			{ x: 470, y: 230 },
		);
		// Once to drop the rect's selection, once to leave.
		await canvas.pressEscape();
		await canvas.pressEscape();
		await expectOutside(canvas);

		const filledFrame = onlyFrameOf(await canvas.savedDoc());
		expect(filledFrame).toMatchObject(drawnFrame);
		// An empty document is entered at full size, so the rect is as large as drawn.
		expect(filledFrame.doc.root).toEqual([
			expect.objectContaining({
				id: rectId,
				type: "rect",
				width: 120,
				height: 80,
			}),
		]);
	});

	test("a frame dragged out of the shape library lands centered on the pointer", async ({
		canvas,
	}) => {
		await canvas.openStencilLibrary();
		const dropPoint = canvas.toScreen({ x: 400, y: 300 });
		await canvas.page
			.locator(selectors.stencilLibraryPanelItem("canvas"))
			.hover();
		await canvas.page.mouse.down();
		await canvas.page.mouse.move(dropPoint.x, dropPoint.y, { steps: 12 });
		await canvas.page.mouse.up();

		await expect
			.poll(async () => (await canvas.savedDoc()).root.length)
			.toBe(1);
		const frame = onlyFrameOf(await canvas.savedDoc());
		expect(frame).toMatchObject({ width: 320, height: 200 });
		// On screen, since opening the library pans the document under the canvas area.
		const box = await canvas.objectById(frame.id).boundingBox();
		expect(box!.x + box!.width / 2).toBeCloseTo(dropPoint.x, 0);
		expect(box!.y + box!.height / 2).toBeCloseTo(dropPoint.y, 0);
	});

	test("an empty frame's outline, all there is of it, can be seen on a dark page", async ({
		canvas,
	}) => {
		const frameId = await canvas.drawShape("Canvas", FRAME_START, FRAME_END);
		const outlineColor = await canvas
			.objectById(frameId)
			.locator('xpath=../*[@data-canvas-export="exclude"]')
			.evaluate((outline) => getComputedStyle(outline).stroke);
		// 3:1 is what WCAG asks of a graphic one has to make out.
		expect(contrastOf(outlineColor, PAGE_COLOR)).toBeGreaterThan(3);
	});
});

test.describe("offering a canvas object", () => {
	/** Draws a frame and enters it. */
	const enterNewFrame = async (canvas: CanvasDriver): Promise<void> => {
		await canvas.drawShape("Canvas", FRAME_START, FRAME_END);
		await canvas.doubleClickAt(ON_FRAME);
		await expectInside(canvas);
	};

	test("the stencil bar and Other shapes offer one outside a frame, and none inside", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const canvasTool = page.locator(selectors.toolButton("Canvas"));
		const otherShapes = page.locator(selectors.stencilBarOtherShapes);
		const canvasItem = page.locator(selectors.otherShapesPopoverItem("canvas"));
		const rectItem = page.locator(selectors.otherShapesPopoverItem("rect"));

		await otherShapes.click();
		await expect(canvasItem).toBeVisible();
		await otherShapes.click();
		await expect(rectItem).toHaveCount(0);

		await enterNewFrame(canvas);
		await expect(page.locator(selectors.toolButton("Rectangle"))).toBeVisible();
		await expect(canvasTool).toHaveCount(0);
		await otherShapes.click();
		await expect(rectItem).toBeVisible();
		await expect(canvasItem).toHaveCount(0);
		await otherShapes.click();

		await page.click(selectors.toolbarCommand("leaveCanvas"));
		await expectOutside(canvas);
		await expect(canvasTool).toBeVisible();
	});

	for (const [library, search] of [
		["the library a host declares", ""],
		["the default library", "?noStencilLibrary"],
	] as const) {
		test(`${library} lists and finds one outside a frame, and none inside`, async ({
			canvas,
		}) => {
			await canvas.goto(search);
			const { page } = canvas;
			const canvasItem = page.locator(
				selectors.stencilLibraryPanelItem("canvas"),
			);
			const rectItem = page.locator(selectors.stencilLibraryPanelItem("rect"));
			const searchBox = page.locator(selectors.stencilLibrarySearch);

			await enterNewFrame(canvas);
			await canvas.openStencilLibrary();
			await expect(rectItem).toBeVisible();
			await expect(canvasItem).toHaveCount(0);
			await searchBox.fill("canvas");
			await expect(rectItem).toHaveCount(0);
			await expect(canvasItem).toHaveCount(0);

			await page.click(selectors.toolbarCommand("leaveCanvas"));
			await expectOutside(canvas);
			await expect(canvasItem).toBeVisible();
			await searchBox.fill("");
			await expect(rectItem).toBeVisible();
			await expect(canvasItem).toBeVisible();
		});
	}
});
