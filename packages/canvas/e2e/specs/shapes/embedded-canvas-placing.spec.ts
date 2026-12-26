import type { CanvasDoc, EmbeddedCanvasDoc } from "@jiscribe/doc";

import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * Placing an empty `canvas` object as any shape is placed, and that it is offered
 * nowhere while a person has one opened.
 */

const FRAME_START = { x: 300, y: 100 };
const FRAME_END = { x: 700, y: 400 };
/** On the frame, clear of the rect drawn in it. */
const ON_FRAME = { x: 650, y: 350 };

const openedScreen = (canvas: CanvasDriver) =>
	canvas.page.locator('[data-canvas-screen="opened"]');

/** Double-clicks the frame drawn from FRAME_START to FRAME_END. */
const openEmbeddedCanvas = async (canvas: CanvasDriver): Promise<void> => {
	const { x, y } = canvas.toScreen(ON_FRAME);
	await canvas.page.mouse.dblclick(x, y);
	await expect(openedScreen(canvas)).toHaveCount(1);
};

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
const onlyEmbeddedCanvasOf = (doc: CanvasDoc): EmbeddedCanvasDoc => {
	expect(doc.root).toHaveLength(1);
	expect(doc.root[0]!.type).toBe("canvas");
	return doc.root[0] as EmbeddedCanvasDoc;
};

test.describe("placing a canvas object", () => {
	test("a frame drawn by dragging is opened, and a rect drawn in it is saved in it", async ({
		canvas,
	}) => {
		await canvas.drawShape("Canvas", FRAME_START, FRAME_END);
		const drawnBox = {
			x: FRAME_START.x,
			y: FRAME_START.y,
			width: FRAME_END.x - FRAME_START.x,
			height: FRAME_END.y - FRAME_START.y,
		};
		const emptyCanvas = onlyEmbeddedCanvasOf(await canvas.savedDoc());
		expect(emptyCanvas).toMatchObject(drawnBox);
		expect(emptyCanvas.doc.root).toEqual([]);

		await openEmbeddedCanvas(canvas);
		const rectId = await canvas.drawShape(
			"Rectangle",
			{ x: 350, y: 150 },
			{ x: 470, y: 230 },
		);
		// Once to drop the rect's selection, once to leave.
		await canvas.pressEscape();
		await canvas.pressEscape();
		await expect(openedScreen(canvas)).toHaveCount(0);

		const filledCanvas = onlyEmbeddedCanvasOf(await canvas.savedDoc());
		expect(filledCanvas).toMatchObject(drawnBox);
		// An empty document is opened at full size, so the rect is as large as drawn.
		expect(filledCanvas.doc.root).toEqual([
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
		const embeddedCanvas = onlyEmbeddedCanvasOf(await canvas.savedDoc());
		expect(embeddedCanvas).toMatchObject({ width: 320, height: 200 });
		// On screen, since opening the library pans the document under the canvas area.
		const box = await canvas.objectById(embeddedCanvas.id).boundingBox();
		expect(box!.x + box!.width / 2).toBeCloseTo(dropPoint.x, 0);
		expect(box!.y + box!.height / 2).toBeCloseTo(dropPoint.y, 0);
	});

	for (const [theme, search] of [
		["dark", ""],
		["light", "?lightTheme"],
	] as const) {
		test(`an empty embedded canvas's outline, all there is of it, can be seen on the ${theme} preset's page`, async ({
			canvas,
		}) => {
			await canvas.goto(search);
			const canvasId = await canvas.drawShape("Canvas", FRAME_START, FRAME_END);
			const outlineColor = await canvas
				.objectById(canvasId)
				.locator('xpath=../*[@data-canvas-export="exclude"]')
				.evaluate((outline) => getComputedStyle(outline).stroke);
			// 3:1 is what WCAG asks of a graphic one has to make out.
			expect(
				contrastOf(outlineColor, await canvas.canvasSurfaceColor()),
			).toBeGreaterThan(3);
		});
	}
});

test.describe("offering a canvas object", () => {
	/** Draws a frame and opens it. */
	const openNewFrame = async (canvas: CanvasDriver): Promise<void> => {
		await canvas.drawShape("Canvas", FRAME_START, FRAME_END);
		await openEmbeddedCanvas(canvas);
	};

	/** Presses the opened canvas's back button; the screen under it has none. */
	const goBack = async (canvas: CanvasDriver): Promise<void> => {
		await openedScreen(canvas)
			.locator(selectors.toolbarCommand("closeCanvas"))
			.click();
		await expect(openedScreen(canvas)).toHaveCount(0);
	};

	test("the stencil bar and Other shapes offer one in the file, and none in an opened canvas", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const fileCanvasTool = page.locator(selectors.toolButton("Canvas"));
		const fileOtherShapes = page.locator(selectors.stencilBarOtherShapes);
		await fileOtherShapes.click();
		await expect(
			page.locator(selectors.otherShapesPopoverItem("canvas")),
		).toBeVisible();
		await fileOtherShapes.click();
		await expect(
			page.locator(selectors.otherShapesPopoverItem("rect")),
		).toHaveCount(0);

		await openNewFrame(canvas);
		const opened = openedScreen(canvas);
		await expect(
			opened.locator(selectors.toolButton("Rectangle")),
		).toBeVisible();
		await expect(opened.locator(selectors.toolButton("Canvas"))).toHaveCount(0);
		await opened.locator(selectors.stencilBarOtherShapes).click();
		await expect(
			opened.locator(selectors.otherShapesPopoverItem("rect")),
		).toBeVisible();
		await expect(
			opened.locator(selectors.otherShapesPopoverItem("canvas")),
		).toHaveCount(0);
		await opened.locator(selectors.stencilBarOtherShapes).click();

		await goBack(canvas);
		await expect(fileCanvasTool).toBeVisible();
	});

	for (const [library, search] of [
		["the library a host declares", ""],
		["the default library", "?noStencilLibrary"],
	] as const) {
		test(`${library} lists and finds one in the file, and none in an opened canvas`, async ({
			canvas,
		}) => {
			await canvas.goto(search);
			const { page } = canvas;
			await openNewFrame(canvas);
			await canvas.openStencilLibrary();
			const opened = openedScreen(canvas);
			await expect(
				opened.locator(selectors.stencilLibraryPanelItem("rect")),
			).toBeVisible();
			await expect(
				opened.locator(selectors.stencilLibraryPanelItem("canvas")),
			).toHaveCount(0);
			await opened.locator(selectors.stencilLibrarySearch).fill("canvas");
			await expect(
				opened.locator(selectors.stencilLibraryPanelItem("rect")),
			).toHaveCount(0);
			await expect(
				opened.locator(selectors.stencilLibraryPanelItem("canvas")),
			).toHaveCount(0);

			// The library stays open on the way back, its search is each screen's own.
			await goBack(canvas);
			const fileCanvasItem = page.locator(
				selectors.stencilLibraryPanelItem("canvas"),
			);
			await expect(fileCanvasItem).toBeVisible();
			await page.locator(selectors.stencilLibrarySearch).fill("canvas");
			await expect(
				page.locator(selectors.stencilLibraryPanelItem("rect")),
			).toHaveCount(0);
			await expect(fileCanvasItem).toBeVisible();
		});
	}
});
