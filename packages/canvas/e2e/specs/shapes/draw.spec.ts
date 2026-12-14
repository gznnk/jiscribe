import type { Point } from "@jiscribe/geometry";

import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors, type ToolTitle } from "../../support/selectors";

/** Arms a drawing tool and waits until the canvas takes it (crosshair). */
const armTool = async (canvas: CanvasDriver, tool: ToolTitle) => {
	await canvas.page.click(selectors.toolButton(tool));
	await expect.poll(() => canvas.isDrawingMode()).toBe(true);
};

/** Double-clicks a content coordinate. */
const doubleClickAt = async (canvas: CanvasDriver, point: Point) => {
	// Against the origin last measured, which arming a tool does not move
	const screen = canvas.toScreen(point);
	await canvas.page.mouse.dblclick(screen.x, screen.y);
};

/** The one shape added since `beforeIds`, with its vertices as saved. */
const addedShapeOf = async (
	canvas: CanvasDriver,
	beforeIds: Set<string | null>,
) => {
	await expect
		.poll(async () => (await canvas.captureObjects()).length)
		.toBe(beforeIds.size + 1);
	const created = (await canvas.captureObjects()).find(
		(obj) => !beforeIds.has(obj.id),
	);
	const saved = (await canvas.savedDoc()).root.find(
		(object) => object.id === created?.id,
	) as { id: string; type: string; points: Point[] } | undefined;
	return { tag: created?.tag, saved };
};

const objectIdsOf = async (canvas: CanvasDriver) =>
	new Set((await canvas.captureObjects()).map((obj) => obj.id));

test.describe("shape drawing", () => {
	test("creates a rect element for Rectangle", async ({ canvas }) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		const created = (await canvas.captureObjects()).find(
			(obj) => obj.id === id,
		);
		expect(created?.tag).toBe("rect");
		// e,f of the transform are the shape's center
		expect(created?.transform).toBe("matrix(1, 0, 0, 1, 500, 260)");
	});

	test("creates an ellipse element for Ellipse", async ({ canvas }) => {
		const id = await canvas.drawShape(
			"Ellipse",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		const created = (await canvas.captureObjects()).find(
			(obj) => obj.id === id,
		);
		expect(created?.tag).toBe("ellipse");
	});

	test("creates a line from a drag for Polyline", async ({ canvas }) => {
		const id = await canvas.drawShape(
			"Polyline",
			{ x: 400, y: 400 },
			{ x: 700, y: 450 },
		);
		const created = (await canvas.captureObjects()).find(
			(obj) => obj.id === id,
		);
		expect(created?.tag).toBe("polyline");
	});

	test("creates a polygon element from a drag for Polygon", async ({
		canvas,
	}) => {
		// Polygon supports Draw mode too and is fitted into the dragged region
		const id = await canvas.drawShape(
			"Polygon",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		const created = (await canvas.captureObjects()).find(
			(obj) => obj.id === id,
		);
		expect(created?.tag).toBe("polygon");
	});

	test("moves a shape by dragging it", async ({ canvas }) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		await canvas.deselect();

		await canvas.drag({ x: 500, y: 260 }, { x: 800, y: 560 });

		await expect
			.poll(async () => {
				const moved = (await canvas.captureObjects()).find(
					(obj) => obj.id === id,
				);
				return moved?.transform;
			})
			.toBe("matrix(1, 0, 0, 1, 800, 560)");
	});

	test("does not pan or zoom the canvas while drawing", async ({ canvas }) => {
		const initialViewBox = await canvas.getViewBox();
		await canvas.drawShape("Rectangle", { x: 200, y: 200 }, { x: 500, y: 400 });
		await canvas.deselect();
		expect(await canvas.getViewBox()).toBe(initialViewBox);
	});

	test.describe("placing vertices one click at a time", () => {
		test("two clicks and a double click place a polyline on the three points", async ({
			canvas,
		}) => {
			const beforeIds = await objectIdsOf(canvas);
			await armTool(canvas, "Polyline");

			await canvas.clickAt({ x: 300, y: 300 });
			await canvas.clickAt({ x: 500, y: 320 });
			await doubleClickAt(canvas, { x: 450, y: 500 });

			const { tag, saved } = await addedShapeOf(canvas, beforeIds);
			expect(tag).toBe("polyline");
			expect(saved?.points).toEqual([
				{ x: 300, y: 300 },
				{ x: 500, y: 320 },
				{ x: 450, y: 500 },
			]);
			expect(await canvas.selectedObjectIds()).toEqual([saved?.id]);
			await expect.poll(() => canvas.isDrawingMode()).toBe(false);
		});

		test("a click on the first vertex closes and places a polygon", async ({
			canvas,
		}) => {
			const beforeIds = await objectIdsOf(canvas);
			await armTool(canvas, "Polygon");

			await canvas.clickAt({ x: 300, y: 300 });
			await canvas.clickAt({ x: 500, y: 300 });
			await canvas.clickAt({ x: 400, y: 480 });
			await canvas.clickAt({ x: 303, y: 302 });

			const { tag, saved } = await addedShapeOf(canvas, beforeIds);
			expect(tag).toBe("polygon");
			expect(saved?.points).toEqual([
				{ x: 300, y: 300 },
				{ x: 500, y: 300 },
				{ x: 400, y: 480 },
			]);
			await expect.poll(() => canvas.isDrawingMode()).toBe(false);
		});

		test("places vertices over a shape already there", async ({ canvas }) => {
			const rectId = await canvas.drawShape(
				"Rectangle",
				{ x: 300, y: 300 },
				{ x: 500, y: 420 },
			);
			await canvas.deselect();
			const beforeIds = await objectIdsOf(canvas);
			await armTool(canvas, "Polyline");

			// Both vertices inside the rect
			await canvas.clickAt({ x: 340, y: 330 });
			await doubleClickAt(canvas, { x: 460, y: 390 });

			const { saved } = await addedShapeOf(canvas, beforeIds);
			expect(saved?.points).toEqual([
				{ x: 340, y: 330 },
				{ x: 460, y: 390 },
			]);
			expect(await canvas.selectedObjectIds()).toEqual([saved?.id]);
			const rect = (await canvas.captureObjects()).find(
				(obj) => obj.id === rectId,
			);
			expect(rect?.transform).toBe("matrix(1, 0, 0, 1, 400, 360)");
		});

		test("a double click short of the minimum places nothing and disarms the tool", async ({
			canvas,
		}) => {
			const before = await canvas.captureObjects();
			await armTool(canvas, "Polyline");

			await canvas.clickAt({ x: 300, y: 300 });
			// The click placed a vertex rather than disarming the tool
			expect(await canvas.isDrawingMode()).toBe(true);
			// Finishes on the one vertex: the same point adds none
			await doubleClickAt(canvas, { x: 300, y: 300 });

			await expect.poll(() => canvas.isDrawingMode()).toBe(false);
			expect(await canvas.captureObjects()).toHaveLength(before.length);
		});

		for (const key of ["Escape", "Enter"]) {
			test(`${key} finishes the path on the vertices placed`, async ({
				canvas,
			}) => {
				const beforeIds = await objectIdsOf(canvas);
				await armTool(canvas, "Polyline");

				await canvas.clickAt({ x: 300, y: 300 });
				await canvas.clickAt({ x: 500, y: 320 });
				await canvas.clickAt({ x: 450, y: 500 });
				await canvas.page.keyboard.press(key);

				const { tag, saved } = await addedShapeOf(canvas, beforeIds);
				expect(tag).toBe("polyline");
				expect(saved?.points).toEqual([
					{ x: 300, y: 300 },
					{ x: 500, y: 320 },
					{ x: 450, y: 500 },
				]);
				expect(await canvas.selectedObjectIds()).toEqual([saved?.id]);
				await expect.poll(() => canvas.isDrawingMode()).toBe(false);
			});
		}

		test("Backspace takes back the last vertex, and the path goes on from the one before", async ({
			canvas,
		}) => {
			const beforeIds = await objectIdsOf(canvas);
			await armTool(canvas, "Polyline");

			await canvas.clickAt({ x: 300, y: 300 });
			await canvas.clickAt({ x: 500, y: 320 });
			await canvas.clickAt({ x: 450, y: 500 });
			await canvas.page.keyboard.press("Backspace");
			await canvas.clickAt({ x: 600, y: 450 });
			await canvas.page.keyboard.press("Enter");

			const { saved } = await addedShapeOf(canvas, beforeIds);
			expect(saved?.points).toEqual([
				{ x: 300, y: 300 },
				{ x: 500, y: 320 },
				{ x: 600, y: 450 },
			]);
		});

		test("taking back the only vertex keeps the tool armed for a new path", async ({
			canvas,
		}) => {
			const beforeIds = await objectIdsOf(canvas);
			await armTool(canvas, "Polyline");

			await canvas.clickAt({ x: 300, y: 300 });
			await canvas.page.keyboard.press("Backspace");
			expect(await canvas.isDrawingMode()).toBe(true);
			expect(await canvas.captureObjects()).toHaveLength(beforeIds.size);

			// The next click opens a new path rather than adding to the old one.
			await canvas.clickAt({ x: 500, y: 320 });
			await doubleClickAt(canvas, { x: 450, y: 500 });

			const { saved } = await addedShapeOf(canvas, beforeIds);
			expect(saved?.points).toEqual([
				{ x: 500, y: 320 },
				{ x: 450, y: 500 },
			]);
		});

		test("Ctrl+Z takes back a vertex, not the last edit, while a path is open", async ({
			canvas,
		}) => {
			const rectId = await canvas.drawShape(
				"Rectangle",
				{ x: 600, y: 200 },
				{ x: 700, y: 280 },
			);
			await canvas.deselect();
			const undoButton = canvas.page.locator(selectors.toolbarCommand("undo"));
			await expect(undoButton).toBeEnabled();
			const beforeIds = await objectIdsOf(canvas);
			await armTool(canvas, "Polyline");

			await canvas.clickAt({ x: 300, y: 300 });
			await canvas.clickAt({ x: 500, y: 320 });
			await canvas.clickAt({ x: 450, y: 500 });
			// History is out of reach for as long as the path is open.
			await expect(undoButton).toBeDisabled();
			await canvas.undo();
			await canvas.page.keyboard.press("Enter");

			const { saved } = await addedShapeOf(canvas, beforeIds);
			expect(saved?.points).toEqual([
				{ x: 300, y: 300 },
				{ x: 500, y: 320 },
			]);
			expect((await canvas.captureObjects()).map((obj) => obj.id)).toContain(
				rectId,
			);
			await expect(undoButton).toBeEnabled();
		});
	});
});
