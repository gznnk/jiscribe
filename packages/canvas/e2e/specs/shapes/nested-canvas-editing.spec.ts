import type { CanvasDoc, NestedCanvasDoc } from "@jiscribe/doc";
import type { Point, Rect } from "@jiscribe/geometry";
import type { Locator } from "@playwright/test";

import {
	FRAME,
	NESTED_BACKGROUND,
	loadDocWithFrame,
	loadNestedCanvasDoc,
	readFit,
	toOuter,
} from "./nestedCanvasDoc";
import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * Editing the document of a `canvas` object in place: getting in and out by
 * pointer and keyboard, what is drawn around the frame while inside, and that an
 * edit made there is the frame's alone.
 *
 * Entering moves nothing on screen, so a point of the page names the same shape
 * before and after: the specs take their points once, from outside.
 */

const OUTER_RECT = { x: 420, y: 100, width: 120, height: 80 };
const OUTER_OBJECTS = [
	{ id: "outer-rect", type: "rect", ...OUTER_RECT, text: "Outer" },
	{
		id: "outer-image",
		type: "image",
		x: 420,
		y: 240,
		width: 80,
		height: 60,
		src: "ok.png",
	},
	{
		id: "outer-line",
		type: "connector",
		points: [],
		source: {
			owner: { id: "frame" },
			anchor: { kind: "connectPoint", id: "rightCenter" },
		},
		target: {
			owner: { id: "outer-rect" },
			anchor: { kind: "connectPoint", id: "leftCenter" },
		},
	},
];

/** On neither a shape nor the frame. */
const OUTSIDE_POINT = { x: 700, y: 400 };

const BACK_BUTTON = selectors.toolbarCommand("leaveCanvas");

const centerOf = ({ x, y, width, height }: Rect): Point => ({
	x: x + width / 2,
	y: y + height / 2,
});

const outerDocument = (canvas: CanvasDriver): Locator =>
	canvas.page.locator(selectors.outerDocument);

const expectInside = (canvas: CanvasDriver): Promise<void> =>
	expect(outerDocument(canvas)).toHaveCount(1);

const expectOutside = async (canvas: CanvasDriver): Promise<void> => {
	await expect(outerDocument(canvas)).toHaveCount(0);
	await expect(canvas.objectById("frame")).toHaveCount(1);
};

/** Where an object is on the page, in px. */
const pageBoxOf = async (canvas: CanvasDriver, id: string): Promise<Rect> => {
	const box = await canvas.objectById(id).boundingBox();
	if (box === null) {
		throw new Error(`${id} is not drawn`);
	}
	return box;
};

const expectSameBox = (actual: Rect, expected: Rect): void => {
	for (const side of ["x", "y", "width", "height"] as const) {
		expect(Math.abs(actual[side] - expected[side]), side).toBeLessThan(1);
	}
};

type SavedRect = { x: number; y: number };

const savedInnerRect = (doc: CanvasDoc, id: string): SavedRect => {
	const frame = doc.root.find(
		(object) => object.id === "frame",
	) as NestedCanvasDoc;
	return frame.doc.root.find(
		(object) => object.id === id,
	) as unknown as SavedRect;
};

/** Where the grid is ruled on the page: its origin, the spacing of its bold lines and the area it fills, in px. */
const readGridOnPage = (canvas: CanvasDriver) =>
	canvas.page.getByTestId("grid-background").evaluate((element) => {
		const gridRect = element as unknown as SVGRectElement;
		const patternId = /#([^")]+)/.exec(gridRect.getAttribute("fill") ?? "")![1];
		const pattern = document.getElementById(
			patternId!,
		) as unknown as SVGPatternElement;
		const { a: pxPerUnit, e: originX, f: originY } = gridRect.getScreenCTM()!;
		const { left, top, right, bottom } = gridRect.getBoundingClientRect();
		return {
			originX,
			originY,
			lineSpacing: pattern.width.baseVal.value * pxPerUnit,
			left,
			top,
			right,
			bottom,
		};
	});

const outerObjectsOf = (doc: CanvasDoc) =>
	doc.root.filter((object) => object.id !== "frame");

test.describe("editing a nested canvas in place", () => {
	/** Free areas of the two inner rects, clear of their text and of the connector. */
	let onInnerA: Point;
	let onInnerB: Point;

	test.beforeEach(async ({ canvas }) => {
		await loadNestedCanvasDoc(canvas, OUTER_OBJECTS);
		const fit = await readFit(canvas);
		onInnerA = toOuter(fit, { x: 80, y: 20 });
		onInnerB = toOuter(fit, { x: 320, y: 190 });
	});

	const enter = async (canvas: CanvasDriver): Promise<void> => {
		await canvas.doubleClickAt(onInnerA);
		await expectInside(canvas);
	};

	/**
	 * Drags inner-b down by 40px of the page, which leaves it selected, and waits
	 * for the drop to be recorded, a frame after the button comes up.
	 */
	const dragInnerBDown = async (canvas: CanvasDriver): Promise<void> => {
		const { y } = savedInnerRect(await canvas.savedDoc(), "inner-b");
		await canvas.selectAt(onInnerB);
		await canvas.drag(onInnerB, { x: onInnerB.x, y: onInnerB.y + 40 });
		await expect
			.poll(async () => savedInnerRect(await canvas.savedDoc(), "inner-b").y)
			.not.toBe(y);
	};

	test("a double-click opens the frame with nothing moving on screen, the surroundings dimmed", async ({
		canvas,
	}) => {
		const ids = ["inner-a", "inner-b", "outer-rect", "outer-image"];
		const boxesBefore = await Promise.all(
			ids.map((id) => pageBoxOf(canvas, id)),
		);
		const surfaceBefore = await canvas.canvasSurfaceColor();

		await enter(canvas);

		for (const [index, id] of ids.entries()) {
			expectSameBox(await pageBoxOf(canvas, id), boxesBefore[index]!);
		}
		expect(await canvas.selectedObjectIds()).toEqual([]);
		// The frame gives way to its region, which keeps its place and its background.
		await expect(canvas.objectById("frame")).toHaveCount(0);
		const regionBox = await canvas.page
			.locator(`[data-entered-canvas-region] > [fill="${NESTED_BACKGROUND}"]`)
			.boundingBox();
		expectSameBox({ ...regionBox!, ...canvas.toContent(regionBox!) }, FRAME);
		// The page keeps the outer document's color, and the outer shapes stay on it.
		expect(await canvas.canvasSurfaceColor()).toBe(surfaceBefore);
		await expect(
			outerDocument(canvas).locator('[data-id="outer-rect"]'),
		).toHaveCount(1);
		await expect(
			outerDocument(canvas).locator('polyline[data-id="outer-line"]').first(),
		).toBeAttached();
		await expect(outerDocument(canvas)).toHaveCSS("opacity", "0.4");
	});

	test("a label inside a document of no background keeps the page's color behind it", async ({
		canvas,
	}) => {
		await loadDocWithFrame(canvas, {
			version: 1,
			background: "#ffeecc",
			root: [
				{
					id: "frame",
					type: "canvas",
					...FRAME,
					doc: {
						version: 1,
						root: [
							{ id: "a", type: "rect", x: 0, y: 0, width: 100, height: 60 },
							{ id: "b", type: "rect", x: 300, y: 0, width: 100, height: 60 },
							{
								id: "labelled",
								type: "connector",
								points: [],
								label: { text: "queue" },
								source: {
									owner: { id: "a" },
									anchor: { kind: "connectPoint", id: "rightCenter" },
								},
								target: {
									owner: { id: "b" },
									anchor: { kind: "connectPoint", id: "leftCenter" },
								},
							},
						],
					},
				},
			],
		});
		const labelBox = canvas.page.locator(
			'foreignObject[data-id="labelled"] > *',
		);
		await expect(labelBox).toHaveCSS("background-color", "rgb(255, 238, 204)");

		// Free of the shapes and the connector.
		await canvas.doubleClickAt({ x: FRAME.x + 100, y: FRAME.y + 110 });
		await expectInside(canvas);
		await expect(labelBox).toHaveCSS("background-color", "rgb(255, 238, 204)");
	});

	test("the grid keeps its lines where they were on screen", async ({
		canvas,
	}) => {
		await canvas.goto("?grid");
		await loadNestedCanvasDoc(canvas, OUTER_OBJECTS);
		const gridBefore = await readGridOnPage(canvas);

		await enter(canvas);

		const gridInside = await readGridOnPage(canvas);
		for (const [name, before] of Object.entries(gridBefore)) {
			expect(
				Math.abs(gridInside[name as keyof typeof gridInside] - before),
				name,
			).toBeLessThan(1);
		}
	});

	test("Enter opens the selected frame, and Escape leaves it at once", async ({
		canvas,
	}) => {
		await canvas.selectAt(onInnerA);
		await canvas.page.keyboard.press("Enter");
		await expectInside(canvas);

		await canvas.pressEscape();
		await expectOutside(canvas);
		expect(await canvas.selectedObjectIds()).toEqual(["frame"]);

		// Neither took the focus out of the canvas: the keys still reach it.
		await canvas.page.keyboard.press("Enter");
		await expectInside(canvas);
	});

	test("a shape dragged inside is saved in the frame's document, the outer objects untouched", async ({
		canvas,
	}) => {
		const savedBefore = await canvas.savedDoc();
		await enter(canvas);
		await dragInnerBDown(canvas);

		const savedAfter = await canvas.savedDoc();
		const innerBefore = savedInnerRect(savedBefore, "inner-b");
		const innerAfter = savedInnerRect(savedAfter, "inner-b");
		// Drawn at half size, so 40px of the page are 80 units inside.
		expect(innerAfter.y - innerBefore.y).toBeCloseTo(80, 0);
		expect(outerObjectsOf(savedAfter)).toEqual(outerObjectsOf(savedBefore));
	});

	test("Escape steps from an open text edit out of the canvas one level at a time", async ({
		canvas,
	}) => {
		await enter(canvas);
		await canvas.typeTextAt(onInnerA, "!");

		await canvas.cancelText();
		await expectInside(canvas);
		expect(await canvas.selectionOutlineKinds()).toEqual(["part"]);

		await canvas.pressEscape();
		await expectInside(canvas);
		expect(await canvas.selectionOutlineKinds()).not.toContain("part");
		expect(await canvas.selectedObjectIds()).toEqual(["inner-a"]);

		await canvas.pressEscape();
		await expectInside(canvas);
		expect(await canvas.selectedObjectIds()).toEqual([]);

		await canvas.pressEscape();
		await expectOutside(canvas);
		expect(await canvas.selectedObjectIds()).toEqual(["frame"]);
	});

	test("the back button is there only inside, left of undo, and leaves with a shape selected", async ({
		canvas,
	}) => {
		const backButton = canvas.page.locator(BACK_BUTTON);
		await expect(backButton).toHaveCount(0);

		await enter(canvas);
		await canvas.selectAt(onInnerB);
		const backBox = await backButton.boundingBox();
		const undoBox = await canvas.page
			.locator(selectors.toolbarCommand("undo"))
			.boundingBox();
		expect(backBox!.x + backBox!.width).toBeLessThanOrEqual(undoBox!.x);

		await backButton.click();
		await expectOutside(canvas);
		await expect(backButton).toHaveCount(0);
		expect(await canvas.selectedObjectIds()).toEqual(["frame"]);
	});

	test("a double-click outside the frame leaves; a single one, or one within it, does not", async ({
		canvas,
	}) => {
		const outerBox = await pageBoxOf(canvas, "outer-rect");
		await enter(canvas);

		await canvas.clickAt(OUTSIDE_POINT);
		await expectInside(canvas);

		// Within the region, right of inner-a and over inner-b.
		await canvas.doubleClickAt({
			x: FRAME.x + FRAME.width - 20,
			y: FRAME.y + 20,
		});
		await expectInside(canvas);

		await canvas.doubleClickAt(OUTSIDE_POINT);
		await expectOutside(canvas);
		expect(await canvas.selectedObjectIds()).toEqual(["frame"]);
		expectSameBox(await pageBoxOf(canvas, "outer-rect"), outerBox);
	});

	test("a double press on the back button leaves and undoes nothing", async ({
		canvas,
	}) => {
		await enter(canvas);
		await dragInnerBDown(canvas);
		const savedInside = await canvas.savedDoc();

		const backBox = await canvas.page.locator(BACK_BUTTON).boundingBox();
		const pressPoint = centerOf(backBox!);
		await canvas.page.mouse.click(pressPoint.x, pressPoint.y);
		// The bar has to be redrawn for the second press to land on undo, as it is
		// between two presses of a hand. Playwright's dblclick() is quicker than that.
		await canvas.page.waitForFunction(
			({ x, y, undoSelector }) =>
				document.elementFromPoint(x, y)?.closest(undoSelector) != null,
			{ ...pressPoint, undoSelector: selectors.toolbarCommand("undo") },
		);
		await canvas.page.mouse.click(pressPoint.x, pressPoint.y);
		await canvas.waitForGestureBatch();

		await expectOutside(canvas);
		expect(await canvas.savedDoc()).toEqual(savedInside);
	});

	test("the dimmed objects take no pointer", async ({ canvas }) => {
		await enter(canvas);
		await canvas.selectAt(onInnerB);

		const onOuterRect = canvas.toScreen(centerOf(OUTER_RECT));
		const hitsOuterDocument = await canvas.page.evaluate(
			({ point, outerDocumentSelector }) =>
				document
					.elementFromPoint(point.x, point.y)
					?.closest(outerDocumentSelector) !== null,
			{ point: onOuterRect, outerDocumentSelector: selectors.outerDocument },
		);
		expect(hitsOuterDocument).toBe(false);

		// Empty canvas as far as the pointer goes: a click drops the selection.
		await canvas.clickAt(centerOf(OUTER_RECT));
		await expectInside(canvas);
		expect(await canvas.selectedObjectIds()).toEqual([]);
	});

	test("undo after leaving takes the inner edit back without entering", async ({
		canvas,
	}) => {
		const savedBefore = await canvas.savedDoc();
		await enter(canvas);
		await dragInnerBDown(canvas);
		await canvas.pressEscape();
		await canvas.pressEscape();
		await expectOutside(canvas);

		await canvas.undo();
		await expect
			.poll(async () => savedInnerRect(await canvas.savedDoc(), "inner-b"))
			.toEqual(savedInnerRect(savedBefore, "inner-b"));
		await expectOutside(canvas);
	});

	test("an image of the outer document stays drawn from entering to leaving", async ({
		canvas,
	}) => {
		const readyImage = canvas.page.locator(
			'g[data-image-status="ready"]:has(> [data-id="outer-image"]) image',
		);
		await expect(readyImage).toHaveCount(1);
		const hrefBefore = await readyImage.getAttribute("href");

		await enter(canvas);
		expect(await readyImage.getAttribute("href")).toBe(hrefBefore);

		await canvas.pressEscape();
		await expectOutside(canvas);
		expect(await readyImage.getAttribute("href")).toBe(hrefBefore);
	});
});
