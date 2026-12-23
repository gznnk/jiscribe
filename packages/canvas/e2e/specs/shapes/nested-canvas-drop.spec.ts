import type { CanvasDoc, NestedCanvasDoc } from "@jiscribe/doc";
import type { Point, Rect } from "@jiscribe/geometry";

import {
	FRAME,
	loadNestedCanvasDoc,
	readFit,
	toOuter,
} from "./nestedCanvasDoc";
import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * Dragging a shape from the document of one `canvas` object into another's: the
 * outline under a held pointer, and where the shape is drawn once it is dropped,
 * which take a real layout. Points are those of the page, taken from outside:
 * neither entering nor the drop moves anything else on screen.
 */

/** Draws its 800 x 640 document at a quarter, where "frame" draws its own at half. */
const SECOND_FRAME = { x: 420, y: 100, width: 200, height: 160 };
const SECOND_SCALE = 0.25;
const SECOND_FRAME_DOC = {
	id: "second",
	type: "canvas",
	...SECOND_FRAME,
	doc: {
		version: 1,
		root: [
			{ id: "other-a", type: "rect", x: 0, y: 0, width: 200, height: 120 },
			{ id: "other-b", type: "rect", x: 600, y: 520, width: 200, height: 120 },
		],
	},
};

const BETWEEN: Point = { x: 360, y: 180 };
const OVER_SECOND: Point = { x: 520, y: 180 };

const DROP_FRAME = '[data-testid="drop-frame"]';

const nestedObjects = (doc: CanvasDoc, frameId: string) => {
	const frame = doc.root.find(({ id }) => id === frameId) as NestedCanvasDoc;
	return frame.doc.root;
};

const nestedIds = async (
	canvas: CanvasDriver,
	frameId: string,
): Promise<string[]> =>
	nestedObjects(await canvas.savedDoc(), frameId).map(({ id }) => id);

/** Where the first element `selector` matches is, in the page's coordinates. */
const boxOf = async (canvas: CanvasDriver, selector: string): Promise<Rect> => {
	const box = await canvas.page.locator(selector).first().boundingBox();
	if (box === null) {
		throw new Error(`${selector} is not drawn`);
	}
	return { ...box, ...canvas.toContent(box) };
};

const expectSameBox = (actual: Rect, expected: Rect, tolerance = 1): void => {
	for (const side of ["x", "y", "width", "height"] as const) {
		expect(Math.abs(actual[side] - expected[side]), side).toBeLessThan(
			tolerance,
		);
	}
};

/** Waits for the person to be inside the canvas object drawn at `rect`. */
const expectInside = async (
	canvas: CanvasDriver,
	rect: Rect,
): Promise<void> => {
	await expect(canvas.page.locator(selectors.outerDocument)).toHaveCount(1);
	await expect
		.poll(async () => {
			const region = await boxOf(canvas, "[data-entered-canvas-region]");
			return Math.abs(region.x - rect.x);
		})
		.toBeLessThan(2);
};

test.describe("dragging a shape into another nested canvas", () => {
	/** In the middle of inner-b, a 160 x 100 rect at (240, 140) of its document. */
	let onInnerB: Point;

	test.beforeEach(async ({ canvas }) => {
		await loadNestedCanvasDoc(canvas);
		const fit = await readFit(canvas);
		onInnerB = toOuter(fit, { x: 320, y: 190 });
		await loadNestedCanvasDoc(canvas, [SECOND_FRAME_DOC]);
		await expect(canvas.objectById("second")).toHaveCount(1);
		await canvas.doubleClickAt(toOuter(fit, { x: 80, y: 20 }));
		await expectInside(canvas, FRAME);
	});

	test("outlines the frame under the pointer, and puts the shape into it on release", async ({
		canvas,
	}) => {
		const otherBefore = await boxOf(canvas, '[data-id="other-b"]');
		const dropFrame = canvas.page.locator(DROP_FRAME);

		await canvas.dragInspecting(onInnerB, BETWEEN, async () => {
			await expect(canvas.page.locator(selectors.outerDocument)).toHaveCount(1);
			await expect(dropFrame).toHaveCount(0);
			const over = canvas.toScreen(OVER_SECOND);
			await canvas.page.mouse.move(over.x, over.y, { steps: 5 });
			await expect(dropFrame).toHaveCount(1);
			// Its stroke, 2px wide, reaches out by half of it.
			expectSameBox(await boxOf(canvas, DROP_FRAME), {
				x: SECOND_FRAME.x - 1,
				y: SECOND_FRAME.y - 1,
				width: SECOND_FRAME.width + 2,
				height: SECOND_FRAME.height + 2,
			});
		});

		await expectInside(canvas, SECOND_FRAME);
		await expect(dropFrame).toHaveCount(0);
		expect(await canvas.selectedObjectIds()).toEqual(["inner-b"]);
		await expect
			.poll(() => nestedIds(canvas, "second"))
			.toEqual(["other-a", "other-b", "inner-b"]);
		expect(await nestedIds(canvas, "frame")).toEqual(["inner-a", "inner-line"]);

		// Around the pointer at the other frame's scale, the size in the file kept.
		expect(nestedObjects(await canvas.savedDoc(), "second")[2]).toMatchObject({
			width: 160,
			height: 100,
		});
		expectSameBox(
			await boxOf(canvas, '[data-id="inner-b"]'),
			{
				x: OVER_SECOND.x - (160 * SECOND_SCALE) / 2,
				y: OVER_SECOND.y - (100 * SECOND_SCALE) / 2,
				width: 160 * SECOND_SCALE,
				height: 100 * SECOND_SCALE,
			},
			1.5,
		);
		// The document it went into did not move under it.
		expectSameBox(await boxOf(canvas, '[data-id="other-b"]'), otherBefore);

		await canvas.undo();
		await expect
			.poll(() => nestedIds(canvas, "second"))
			.toEqual(["other-a", "other-b"]);
		expect(await nestedIds(canvas, "frame")).toEqual([
			"inner-a",
			"inner-b",
			"inner-line",
		]);
		await expectInside(canvas, SECOND_FRAME);
	});

	test("leaves the shape in its own document when released between the frames", async ({
		canvas,
	}) => {
		const before = nestedObjects(await canvas.savedDoc(), "frame");

		await canvas.drag(onInnerB, BETWEEN);

		await expect
			.poll(async () => nestedObjects(await canvas.savedDoc(), "frame"))
			.not.toEqual(before);
		expect(await nestedIds(canvas, "frame")).toEqual([
			"inner-a",
			"inner-b",
			"inner-line",
		]);
		expect(await nestedIds(canvas, "second")).toEqual(["other-a", "other-b"]);
		await expectInside(canvas, FRAME);
		expect(await canvas.selectedObjectIds()).toEqual(["inner-b"]);
	});
});
