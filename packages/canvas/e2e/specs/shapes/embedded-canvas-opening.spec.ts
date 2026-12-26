import type { CanvasDoc, EmbeddedCanvasDoc, RectDoc } from "@jiscribe/doc";
import type { Locator } from "@playwright/test";

import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { flushFrames } from "../../support/cdpTouch";
import { selectors } from "../../support/selectors";

/**
 * A `canvas` object is opened over the main document, edited there as a canvas
 * of its own, and left again, on one undo history. The main document's screen stays on the
 * page under it, inert, which is what the driver's locators leave out
 * (`inShownScreen`).
 */

const FRAME = { x: 300, y: 200, width: 200, height: 120 };
const FRAME_CENTER = { x: 400, y: 260 };
const OUTSIDE_RECT_CENTER = { x: 750, y: 260 };

const createDocText = (
	innerRoot: unknown[] = createInnerRoot(),
	{
		background = "#e8f0ff",
		innerBackground,
		outsideX = 700,
	}: { background?: string; innerBackground?: string; outsideX?: number } = {},
): string =>
	JSON.stringify({
		version: 1,
		background,
		root: [
			{
				id: "frame",
				type: "canvas",
				...FRAME,
				doc: { version: 1, background: innerBackground, root: innerRoot },
			},
			{
				id: "outside",
				type: "rect",
				x: outsideX,
				y: 200,
				width: 100,
				height: 120,
			},
		],
	});

function createInnerRoot(): object[] {
	return [
		{ id: "inner-a", type: "rect", x: 0, y: 0, width: 160, height: 100 },
		{ id: "inner-b", type: "rect", x: 240, y: 140, width: 160, height: 100 },
	];
}

async function loadDoc(canvas: CanvasDriver, docText = createDocText()) {
	await canvas.page.evaluate((text) => {
		(
			window as unknown as { __setHarnessDoc: (docText: string) => void }
		).__setHarnessDoc(text);
	}, docText);
}

const openedScreen = (canvas: CanvasDriver) =>
	canvas.page.locator('[data-canvas-screen="opened"]');

const mainScreen = (canvas: CanvasDriver) =>
	canvas.page.locator('[data-canvas-screen="main"]');

async function doubleClickFrame(canvas: CanvasDriver) {
	const screen = canvas.toScreen(FRAME_CENTER);
	await canvas.page.mouse.dblclick(screen.x, screen.y);
}

async function openEmbeddedCanvas(canvas: CanvasDriver) {
	await doubleClickFrame(canvas);
	await expect(openedScreen(canvas)).toHaveCount(1);
}

/** Centre of an object as drawn, in content coordinates. */
async function centerOf(canvas: CanvasDriver, id: string) {
	const box = await canvas.objectById(id).boundingBox();
	if (box === null) {
		throw new Error(`${id} is not drawn`);
	}
	return canvas.toContent({
		x: box.x + box.width / 2,
		y: box.y + box.height / 2,
	});
}

const xOf = (doc: CanvasDoc, id: string): number =>
	(doc.root.find((object) => object.id === id) as RectDoc).x;

async function embeddedDocOf(
	canvas: CanvasDriver,
	canvasId = "frame",
): Promise<CanvasDoc> {
	const saved = await canvas.savedDoc();
	return (saved.root.find(({ id }) => id === canvasId) as EmbeddedCanvasDoc)
		.doc;
}

async function embeddedXOf(canvas: CanvasDriver, id: string): Promise<number> {
	return xOf(await embeddedDocOf(canvas), id);
}

/**
 * Presses one spot as fast as a person can: within a double-click of each other, each
 * after what the one before did is on the screen.
 */
async function pressInQuickSuccession(
	canvas: CanvasDriver,
	screen: { x: number; y: number },
	count: number,
) {
	await canvas.page.mouse.move(screen.x, screen.y);
	for (let press = 0; press < count; press++) {
		await canvas.page.mouse.down();
		await canvas.page.mouse.up();
		await flushFrames(canvas.page);
	}
}

async function centerOnScreen(button: Locator) {
	const box = await button.boundingBox();
	if (box === null) {
		throw new Error("the button is not drawn");
	}
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const closeButton = (canvas: CanvasDriver) =>
	canvas.locate(selectors.toolbarCommand("closeCanvas"));

const interactionStatus = (canvas: CanvasDriver) =>
	canvas.page.evaluate(() =>
		(
			window as unknown as {
				__canvasHandle: {
					interaction: {
						getStatus(): { openCanvasId: string | null; isBusy: boolean };
					};
				};
			}
		).__canvasHandle.interaction.getStatus(),
	);

const readOpenCanvasId = async (canvas: CanvasDriver) =>
	(await interactionStatus(canvas)).openCanvasId;

/** What the frame holds with a canvas (`inner-frame`) added, which holds the rect `deep`. */
const createNestedInnerRoot = ({
	middleX = 0,
	deepX = 0,
}: { middleX?: number; deepX?: number } = {}) => {
	const [innerA, ...others] = createInnerRoot();
	return [
		{ ...innerA, x: middleX },
		...others,
		{
			id: "inner-frame",
			type: "canvas",
			x: 240,
			y: 0,
			width: 160,
			height: 100,
			doc: {
				version: 1,
				root: [
					{ id: "deep", type: "rect", x: deepX, y: 0, width: 80, height: 60 },
				],
			},
		},
	];
};

/** Opens `inner-frame`, the frame's own canvas being on screen. */
const openInnerCanvas = async (canvas: CanvasDriver) => {
	const center = canvas.toScreen(await centerOf(canvas, "inner-frame"));
	await canvas.page.mouse.dblclick(center.x, center.y);
	await expect.poll(() => readOpenCanvasId(canvas)).toBe("inner-frame");
};

test.describe("opening an embedded canvas", () => {
	test.beforeEach(async ({ canvas }) => {
		await loadDoc(canvas);
		await expect(canvas.objectById("frame")).toHaveCount(1);
		// A worker's first savedDoc loads the document package, which can take longer
		// than a poll waits.
		await canvas.savedDoc();
	});

	test("a double-click shows its document alone, whole and no larger than life", async ({
		canvas,
	}) => {
		await expect(closeButton(canvas)).toHaveCount(0);
		await openEmbeddedCanvas(canvas);

		await expect(canvas.objectById("inner-a")).toBeVisible();
		await expect(canvas.locate('[data-id="outside"]')).toHaveCount(0);
		await expect(closeButton(canvas)).toHaveCount(1);
		const box = await canvas.objectById("inner-a").boundingBox();
		// Its 160 at zoom 1, and the outline around it.
		expect(box!.width).toBeCloseTo(162, 0);
		expect((await interactionStatus(canvas)).openCanvasId).toBe("frame");

		// Under it the main document's screen takes neither the pointer nor the keyboard, and
		// is not seen.
		await expect(mainScreen(canvas)).toHaveAttribute("inert", "");
		await expect(mainScreen(canvas)).toHaveCSS("opacity", "0");
		// The document has no background of its own: the one its frame lies on shows.
		expect(await canvas.canvasSurfaceColor()).toBe("rgb(232, 240, 255)");
	});

	test("its ground looks as it did in the frame, over a see-through background too", async ({
		canvas,
	}) => {
		/** What is painted at a point of the content with nothing on it. */
		const readGround = async (content: { x: number; y: number }) => {
			const { x, y } = canvas.toScreen(content);
			const clip = { x: Math.round(x), y: Math.round(y), width: 1, height: 1 };
			const png = (await canvas.page.screenshot({ clip })).toString("base64");
			return canvas.page.evaluate(async (source) => {
				const image = new Image();
				image.src = `data:image/png;base64,${source}`;
				await image.decode();
				const context = document.createElement("canvas").getContext("2d")!;
				context.drawImage(image, 0, 0);
				return [...context.getImageData(0, 0, 1, 1).data];
			}, png);
		};
		const background = "rgba(255, 0, 0, 0.3)";
		for (const innerBackground of [undefined, "rgba(0, 0, 255, 0.3)"]) {
			await loadDoc(
				canvas,
				createDocText(undefined, { background, innerBackground }),
			);
			// Between the two rects, in the frame and on the screen of its own.
			const groundInFrame = await readGround({ x: 440, y: 230 });
			await openEmbeddedCanvas(canvas);
			const firstRect = await canvas.objectById("inner-a").boundingBox();
			const groundOpened = await readGround(
				canvas.toContent({
					x: firstRect!.x + firstRect!.width + 40,
					y: firstRect!.y + firstRect!.height / 2,
				}),
			);
			// Each layer blended rounds once, and the two screens stack them differently.
			for (const [channel, value] of groundOpened.entries()) {
				expect(Math.abs(value - groundInFrame[channel]!)).toBeLessThanOrEqual(
					2,
				);
			}
			await closeButton(canvas).click();
			await expect(openedScreen(canvas)).toHaveCount(0);
		}
	});

	test("a background that is no color fetches nothing", async ({ canvas }) => {
		const fetchedUrls: string[] = [];
		canvas.page.on("request", (request) => {
			fetchedUrls.push(request.url());
		});
		await loadDoc(
			canvas,
			createDocText(undefined, {
				background:
					'red, red), image-set("http://127.0.0.1:9/fetched.png" 1x), linear-gradient(red',
				innerBackground: "rgba(0, 0, 255, 0.3)",
			}),
		);
		await openEmbeddedCanvas(canvas);
		await flushFrames(canvas.page);
		expect(fetchedUrls.filter((url) => url.includes("fetched.png"))).toEqual(
			[],
		);
	});

	test("the viewport handle moves its camera, and converts points through it", async ({
		canvas,
	}) => {
		await openEmbeddedCanvas(canvas);
		const readConversion = (camera?: {
			minX: number;
			minY: number;
			zoom: number;
		}) =>
			canvas.page.evaluate((nextCamera) => {
				const { viewport } = (
					window as unknown as {
						__canvasHandle: {
							viewport: {
								setViewport(camera: object): void;
								getViewport(): { minX: number; minY: number; zoom: number };
								toClient(point: object): { x: number; y: number };
							};
						};
					}
				).__canvasHandle;
				if (nextCamera !== undefined) {
					viewport.setViewport(nextCamera);
				}
				const { minX, minY } = viewport.getViewport();
				return {
					minX,
					cameraCorner: viewport.toClient({ x: minX, y: minY }),
				};
			}, camera);
		const { cameraCorner } = await readConversion();
		await readConversion({ minX: 100, minY: 50, zoom: 2 });
		await flushFrames(canvas.page);

		const moved = await readConversion();
		expect(moved.minX).toBe(100);
		expect(moved.cameraCorner.x).toBeCloseTo(cameraCorner.x, 0);
		expect(moved.cameraCorner.y).toBeCloseTo(cameraCorner.y, 0);
	});

	test("Enter opens the selected frame, and the selection menu's button does too", async ({
		canvas,
	}) => {
		await canvas.selectAt(FRAME_CENTER);
		await canvas.page.keyboard.press("Enter");
		await expect(openedScreen(canvas)).toHaveCount(1);

		await canvas.page.keyboard.press("Escape");
		await expect(openedScreen(canvas)).toHaveCount(0);

		await canvas.locate(selectors.objectMenuCommand("openCanvas")).click();
		await expect(openedScreen(canvas)).toHaveCount(1);
	});

	test("an edit in it lands in the file, and undo and redo take it back and forth in place", async ({
		canvas,
	}) => {
		await openEmbeddedCanvas(canvas);
		const from = await centerOf(canvas, "inner-a");
		await canvas.drag(from, { x: from.x - 60, y: from.y });
		await expect.poll(() => embeddedXOf(canvas, "inner-a")).not.toBe(0);
		const movedX = await embeddedXOf(canvas, "inner-a");

		await canvas.undo();
		await expect.poll(() => embeddedXOf(canvas, "inner-a")).toBe(0);
		await expect(openedScreen(canvas)).toHaveCount(1);

		await canvas.redo();
		await expect.poll(() => embeddedXOf(canvas, "inner-a")).toBe(movedX);
		await expect(openedScreen(canvas)).toHaveCount(1);
	});

	test("the file exported meanwhile holds the edit, which its own screen draws on coming back", async ({
		canvas,
	}) => {
		const inMainScreen = mainScreen(canvas).locator(
			'[data-embedded-canvas-drawing] [data-id="inner-a"]',
		);
		const matrixBefore = await inMainScreen.getAttribute("transform");
		await openEmbeddedCanvas(canvas);
		await canvas.clickAt(await centerOf(canvas, "inner-a"));
		await canvas.page.keyboard.press("Shift+ArrowDown");
		const matrixEdited = await canvas
			.objectById("inner-a")
			.getAttribute("transform");
		expect(matrixEdited).not.toBe(matrixBefore);
		await expect(inMainScreen).toHaveAttribute("transform", matrixBefore!);

		const svgText = await canvas.exportedSvgText();
		expect(svgText).toContain(`transform="${matrixEdited}"`);
		expect(svgText).not.toContain(`transform="${matrixBefore}"`);

		// The opened document alone, when asked for: its shapes, and it as the source.
		const openedSvgText = await canvas.exportedSvgText({ document: "open" });
		expect(openedSvgText).toContain('data-id="inner-a"');
		expect(openedSvgText).not.toContain('data-id="outside"');
		expect(await canvas.savedDoc({ document: "open" })).toEqual(
			await embeddedDocOf(canvas),
		);

		await closeButton(canvas).click();
		await expect(inMainScreen).toHaveAttribute("transform", matrixEdited!);
	});

	test("undoing past its own edits goes back to the file, where the edit shows", async ({
		canvas,
	}) => {
		await canvas.drag(OUTSIDE_RECT_CENTER, {
			x: OUTSIDE_RECT_CENTER.x + 80,
			y: OUTSIDE_RECT_CENTER.y,
		});
		await openEmbeddedCanvas(canvas);
		const from = await centerOf(canvas, "inner-a");
		await canvas.drag(from, { x: from.x - 60, y: from.y });
		await expect.poll(() => embeddedXOf(canvas, "inner-a")).not.toBe(0);

		await canvas.undo();
		await expect.poll(() => embeddedXOf(canvas, "inner-a")).toBe(0);
		await expect(openedScreen(canvas)).toHaveCount(1);
		await canvas.undo();
		await expect(openedScreen(canvas)).toHaveCount(0);
		expect(xOf(await canvas.savedDoc(), "outside")).toBe(700);
	});

	test("Escape steps out of the text, then the selection, then the canvas", async ({
		canvas,
	}) => {
		await openEmbeddedCanvas(canvas);
		const target = await centerOf(canvas, "inner-a");
		await canvas.selectAt(target);
		await canvas.page.keyboard.press("Enter");
		await expect(canvas.locate(selectors.textEditor)).toHaveCount(1);

		await canvas.page.keyboard.press("Escape");
		await expect(canvas.locate(selectors.textEditor)).toHaveCount(0);
		// The body the text was typed in, then the object, then nothing.
		for (const remainingOutlineCount of [1, 0]) {
			await canvas.page.keyboard.press("Escape");
			await expect(canvas.locate(selectors.selectionOutline)).toHaveCount(
				remainingOutlineCount,
			);
			await expect(openedScreen(canvas)).toHaveCount(1);
		}

		await canvas.page.keyboard.press("Escape");
		await expect(openedScreen(canvas)).toHaveCount(0);
		expect(await canvas.selectedObjectIds()).toEqual(["frame"]);
		expect((await interactionStatus(canvas)).openCanvasId).toBeNull();
	});

	test("the back button commits a text being typed", async ({ canvas }) => {
		await openEmbeddedCanvas(canvas);
		await canvas.selectAt(await centerOf(canvas, "inner-a"));
		await canvas.page.keyboard.press("Enter");
		await expect(canvas.locate(selectors.textEditor)).toHaveCount(1);
		await canvas.page.keyboard.type("typed");
		await closeButton(canvas).click();

		await expect(openedScreen(canvas)).toHaveCount(0);
		expect(JSON.stringify(await embeddedDocOf(canvas))).toContain("typed");
	});

	test("the second press on the back button does not land on undo", async ({
		canvas,
	}) => {
		await canvas.drag(OUTSIDE_RECT_CENTER, {
			x: OUTSIDE_RECT_CENTER.x + 80,
			y: OUTSIDE_RECT_CENTER.y,
		});
		const saved = await canvas.savedDoc();
		await openEmbeddedCanvas(canvas);
		await pressInQuickSuccession(
			canvas,
			await centerOnScreen(closeButton(canvas)),
			2,
		);

		await expect(openedScreen(canvas)).toHaveCount(0);
		expect(await canvas.savedDoc()).toEqual(saved);
	});

	test("quick presses on undo go on as undo after one of them went back to the file", async ({
		canvas,
	}) => {
		const moveOutside = async (x: number) =>
			canvas.drag(
				{ x, y: OUTSIDE_RECT_CENTER.y },
				{ x: x + 40, y: OUTSIDE_RECT_CENTER.y },
			);
		await moveOutside(OUTSIDE_RECT_CENTER.x);
		await moveOutside(OUTSIDE_RECT_CENTER.x + 40);
		await moveOutside(OUTSIDE_RECT_CENTER.x + 80);
		await openEmbeddedCanvas(canvas);
		await pressInQuickSuccession(
			canvas,
			await centerOnScreen(canvas.locate(selectors.toolbarCommand("undo"))),
			3,
		);

		await expect(openedScreen(canvas)).toHaveCount(0);
		await expect
			.poll(async () => xOf(await canvas.savedDoc(), "outside"))
			.toBe(700);
	});

	test("the third press of a triple click does nothing on the canvas it opened", async ({
		canvas,
	}) => {
		// Filling the screen, so the third press would land on it.
		await loadDoc(
			canvas,
			createDocText([
				{ id: "wide", type: "rect", x: 0, y: 0, width: 4000, height: 3000 },
			]),
		);
		await pressInQuickSuccession(canvas, canvas.toScreen(FRAME_CENTER), 3);

		await expect(openedScreen(canvas)).toHaveCount(1);
		await expect(canvas.locate(selectors.control)).toHaveCount(0);
	});

	test("copied objects go into it and out of it", async ({ canvas }) => {
		await canvas.selectAt(OUTSIDE_RECT_CENTER);
		await canvas.page.keyboard.press("Control+c");
		await openEmbeddedCanvas(canvas);
		await canvas.page.keyboard.press("Control+v");
		await expect
			.poll(async () => (await embeddedDocOf(canvas)).root.length)
			.toBe(3);

		await canvas.page.keyboard.press("Escape");
		await canvas.selectAt(await centerOf(canvas, "inner-a"));
		await canvas.page.keyboard.press("Control+x");
		await expect
			.poll(async () => (await embeddedDocOf(canvas)).root.length)
			.toBe(2);
		await closeButton(canvas).click();
		await expect(openedScreen(canvas)).toHaveCount(0);
		await canvas.page.keyboard.press("Control+v");
		await expect
			.poll(async () => (await canvas.savedDoc()).root.length)
			.toBe(3);
	});

	test("a pasted canvas object goes into it, its content with it", async ({
		canvas,
	}) => {
		await canvas.selectAt(FRAME_CENTER);
		await canvas.page.keyboard.press("Control+c");
		await openEmbeddedCanvas(canvas);
		await canvas.page.keyboard.press("Control+v");
		await expect
			.poll(async () => (await embeddedDocOf(canvas)).root.length)
			.toBe(3);
		const pasted = (await embeddedDocOf(canvas)).root[2] as EmbeddedCanvasDoc;
		expect(pasted.type).toBe("canvas");
		expect(pasted.doc.root).toHaveLength(2);
	});

	test("a canvas inside it opens in its place, and each Escape or press goes back one", async ({
		canvas,
	}) => {
		await loadDoc(
			canvas,
			createDocText(createNestedInnerRoot(), { innerBackground: "#ffeecc" }),
		);
		const deepX = async () =>
			xOf(
				(
					(await embeddedDocOf(canvas)).root.find(
						({ id }) => id === "inner-frame",
					) as EmbeddedCanvasDoc
				).doc,
				"deep",
			);
		const openCanvasId = () => readOpenCanvasId(canvas);
		await openEmbeddedCanvas(canvas);
		const outerViewBox = await canvas.getViewBox();
		await openInnerCanvas(canvas);
		await expect(openedScreen(canvas)).toHaveCount(1);
		await expect(canvas.objectById("deep")).toBeVisible();
		await expect(canvas.locate('[data-id="inner-a"]')).toHaveCount(0);
		// It has no background of its own: that of the canvas it lies in shows.
		expect(await canvas.canvasSurfaceColor()).toBe("rgb(255, 238, 204)");

		const from = await centerOf(canvas, "deep");
		await canvas.drag(from, { x: from.x - 60, y: from.y });
		await expect.poll(deepX).toBeLessThan(-40);
		await canvas.undo();
		await expect.poll(deepX).toBe(0);
		expect(await openCanvasId()).toBe("inner-frame");
		await canvas.redo();
		await expect.poll(deepX).toBeLessThan(-40);

		// The selection first, then the canvas, on either level.
		await canvas.page.keyboard.press("Escape");
		await canvas.page.keyboard.press("Escape");
		await expect.poll(openCanvasId).toBe("frame");
		// It is selected, which leaves its menu showing.
		await expect(
			canvas.locate(selectors.objectMenuCommand("openCanvas")),
		).toBeVisible();
		expect(await canvas.getViewBox()).toBe(outerViewBox);
		await canvas.page.keyboard.press("Escape");
		await canvas.page.keyboard.press("Escape");
		await expect(openedScreen(canvas)).toHaveCount(0);
		expect(await canvas.selectedObjectIds()).toEqual(["frame"]);

		await openEmbeddedCanvas(canvas);
		await openInnerCanvas(canvas);
		await closeButton(canvas).click();
		await expect.poll(openCanvasId).toBe("frame");
		// No double-click of the one before, which the canvas would let pass.
		await canvas.page.waitForTimeout(600);
		await closeButton(canvas).click();
		await expect(openedScreen(canvas)).toHaveCount(0);
		await expect.poll(deepX).toBeLessThan(-40);
	});

	test("a document changed around an inner canvas leaves a drag in it going, one changed in it stops it", async ({
		canvas,
	}) => {
		const { page } = canvas;
		const loadNested = (positions?: { middleX?: number; deepX?: number }) =>
			loadDoc(canvas, createDocText(createNestedInnerRoot(positions)));
		const leftOf = async () =>
			(await canvas.objectById("deep").boundingBox())!.x;
		await loadNested();
		await openEmbeddedCanvas(canvas);
		await openInnerCanvas(canvas);
		const from = canvas.toScreen(await centerOf(canvas, "deep"));
		const startLeft = await leftOf();
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(from.x, from.y - 60, { steps: 4 });
		await flushFrames(page);

		await loadNested({ middleX: -40 });
		await page.mouse.move(from.x - 90, from.y - 60, { steps: 4 });
		await expect
			.poll(async () => startLeft - (await leftOf()))
			.toBeGreaterThan(80);

		await loadNested({ middleX: -40, deepX: 30 });
		await flushFrames(page);
		await page.mouse.move(from.x - 180, from.y - 60, { steps: 4 });
		await flushFrames(page);
		expect(Math.round((await leftOf()) - startLeft)).toBe(30);
		await page.mouse.up();
		expect(await readOpenCanvasId(canvas)).toBe("inner-frame");
	});

	test("a document from the host keeps it open while its frame is there", async ({
		canvas,
	}) => {
		await openEmbeddedCanvas(canvas);
		await loadDoc(
			canvas,
			createDocText([
				{ id: "inner-c", type: "rect", x: 0, y: 0, width: 160, height: 100 },
			]),
		);
		await expect(canvas.objectById("inner-c")).toBeVisible();
		await expect(openedScreen(canvas)).toHaveCount(1);

		await loadDoc(canvas, JSON.stringify({ version: 1, root: [] }));
		await expect(openedScreen(canvas)).toHaveCount(0);
		// The keyboard is on the main document's screen without a press there.
		await canvas.page.keyboard.press("Control+z");
		await expect(canvas.objectById("frame")).toHaveCount(1);
	});

	test("a document changed elsewhere leaves a drag in it going", async ({
		canvas,
	}) => {
		const { page } = canvas;
		await openEmbeddedCanvas(canvas);
		const from = canvas.toScreen(await centerOf(canvas, "inner-a"));
		const leftOf = async () =>
			(await canvas.objectById("inner-a").boundingBox())!.x;
		const startLeft = await leftOf();
		await page.mouse.move(from.x, from.y);
		await page.mouse.down();
		await page.mouse.move(from.x, from.y - 60, { steps: 4 });
		await flushFrames(page);

		await loadDoc(canvas, createDocText(undefined, { outsideX: 800 }));
		await page.mouse.move(from.x - 90, from.y - 60, { steps: 4 });
		await expect
			.poll(async () => startLeft - (await leftOf()))
			.toBeGreaterThan(80);
		await page.mouse.up();

		await expect.poll(() => embeddedXOf(canvas, "inner-a")).toBeLessThan(-80);
		expect(xOf(await canvas.savedDoc(), "outside")).toBe(800);
	});

	test("a document changed in it stops a pan in it", async ({ canvas }) => {
		const { page } = canvas;
		await openEmbeddedCanvas(canvas);
		const viewBoxBefore = await canvas.getViewBox();
		await page.mouse.move(600, 400);
		await page.mouse.down({ button: "middle" });
		await page.mouse.move(700, 460, { steps: 8 });
		await expect.poll(() => canvas.getViewBox()).not.toBe(viewBoxBefore);

		const [innerA] = createInnerRoot();
		await loadDoc(canvas, createDocText([innerA]));
		await expect(canvas.objectById("inner-b")).toHaveCount(0);
		await expect(openedScreen(canvas)).toHaveCount(1);
		await flushFrames(page);
		const viewBoxAfter = await canvas.getViewBox();
		await page.mouse.move(300, 200, { steps: 8 });
		await flushFrames(page);
		expect(await canvas.getViewBox()).toBe(viewBoxAfter);
		await page.mouse.up({ button: "middle" });
	});

	test("the sidebars' form is carried in and out", async ({ canvas }) => {
		await openEmbeddedCanvas(canvas);
		await canvas.toggleSidebars();
		await expect(canvas.locate(selectors.propertyPanel)).toBeVisible();
		await closeButton(canvas).click();
		await expect(openedScreen(canvas)).toHaveCount(0);
		await expect(canvas.locate(selectors.propertyPanel)).toBeVisible();
	});
});
