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

		test("a right click mid-path opens the menu, and the next click closes it and places a vertex", async ({
			canvas,
		}) => {
			const beforeIds = await objectIdsOf(canvas);
			await armTool(canvas, "Polyline");
			await canvas.clickAt({ x: 300, y: 300 });

			// Opened clear of the next vertex, so the click lands on the canvas.
			await canvas.openContextMenu({ x: 650, y: 200 });
			await canvas.clickAt({ x: 500, y: 320 });
			await expect.poll(() => canvas.contextMenuVisible()).toBe(false);

			await doubleClickAt(canvas, { x: 450, y: 500 });
			const { saved } = await addedShapeOf(canvas, beforeIds);
			expect(saved?.points).toEqual([
				{ x: 300, y: 300 },
				{ x: 500, y: 320 },
				{ x: 450, y: 500 },
			]);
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

	test.describe("the preview of a path being placed", () => {
		/** Moves the mouse, buttons up, to a content coordinate. */
		const moveTo = async (canvas: CanvasDriver, point: Point) => {
			const screen = canvas.toScreen(point);
			await canvas.page.mouse.move(screen.x, screen.y, { steps: 2 });
		};

		const previewOf = (canvas: CanvasDriver) =>
			canvas.page.locator(selectors.drawingPreview);
		const ghostOf = (canvas: CanvasDriver) =>
			previewOf(canvas).locator(selectors.object);
		const startMarkerOf = (canvas: CanvasDriver) =>
			previewOf(canvas).getByTestId("drawing-preview:start");

		test("the first vertex shows its marker, and moving the mouse pulls a rubber band from it", async ({
			canvas,
		}) => {
			await armTool(canvas, "Polyline");
			await canvas.clickAt({ x: 300, y: 300 });
			await expect(startMarkerOf(canvas)).toHaveCount(1);
			// Nothing to pull until the pointer moves off the vertex just placed
			await expect(ghostOf(canvas)).toHaveCount(0);

			// A move with no button held: only a hover can carry it to the canvas
			await moveTo(canvas, { x: 500, y: 400 });
			await expect(ghostOf(canvas)).toHaveCount(1);
			// Its box is padded evenly (the hit stroke), so its center is the
			// segment's midpoint: (300, 300) to (500, 400)
			const midpoint = canvas.toScreen({ x: 400, y: 350 });
			await expect
				.poll(async () => {
					const box = await ghostOf(canvas).boundingBox();
					return box === null
						? null
						: [box.x + box.width / 2, box.y + box.height / 2].map(Math.round);
				})
				.toEqual([midpoint.x, midpoint.y].map(Math.round));
		});

		test("the rubber band leaves the canvas with the pointer", async ({
			canvas,
		}) => {
			await armTool(canvas, "Polyline");
			await canvas.clickAt({ x: 300, y: 300 });
			await moveTo(canvas, { x: 500, y: 400 });
			await expect(ghostOf(canvas)).toHaveCount(1);

			await canvas.page.hover(selectors.toolButton("Rectangle"));
			await expect(ghostOf(canvas)).toHaveCount(0);
			// The path itself is still open
			await expect(startMarkerOf(canvas)).toHaveCount(1);
		});

		test("the rubber band hides while Space is held for a pan, and comes back on the next move", async ({
			canvas,
		}) => {
			await armTool(canvas, "Polyline");
			await canvas.clickAt({ x: 300, y: 300 });
			await moveTo(canvas, { x: 500, y: 400 });
			await expect(ghostOf(canvas)).toHaveCount(1);

			await canvas.page.keyboard.down("Space");
			await expect(ghostOf(canvas)).toHaveCount(0);
			await moveTo(canvas, { x: 520, y: 420 });
			await expect(ghostOf(canvas)).toHaveCount(0);
			// The path itself is still open
			await expect(startMarkerOf(canvas)).toHaveCount(1);

			await canvas.page.keyboard.up("Space");
			await moveTo(canvas, { x: 540, y: 440 });
			await expect(ghostOf(canvas)).toHaveCount(1);
		});

		test("the marker fills in where a press would close the polygon", async ({
			canvas,
		}) => {
			await armTool(canvas, "Polygon");
			await canvas.clickAt({ x: 300, y: 300 });
			await canvas.clickAt({ x: 500, y: 300 });
			await canvas.clickAt({ x: 400, y: 480 });

			await moveTo(canvas, { x: 350, y: 420 });
			await expect(startMarkerOf(canvas)).toHaveAttribute(
				"data-closing",
				"false",
			);
			await moveTo(canvas, { x: 303, y: 302 });
			await expect(startMarkerOf(canvas)).toHaveAttribute(
				"data-closing",
				"true",
			);
		});

		test("the guides of the snap and the Shift lock follow the rubber band", async ({
			canvas,
		}) => {
			await canvas.drawShape(
				"Rectangle",
				{ x: 300, y: 300 },
				{ x: 500, y: 420 },
			);
			await canvas.deselect();
			await armTool(canvas, "Polyline");
			await canvas.clickAt({ x: 650, y: 200 });

			// Near the rect's left edge, far from anything else on either axis
			await moveTo(canvas, { x: 302, y: 560 });
			await expect.poll(() => canvas.snapGuideCoordinates("x")).toEqual([300]);

			await canvas.page.keyboard.down("Shift");
			try {
				await moveTo(canvas, { x: 820, y: 210 });
				await expect
					.poll(() => canvas.axisLockGuideCoordinates("y"))
					.toEqual([200]);
			} finally {
				await canvas.page.keyboard.up("Shift");
			}
		});

		test("finishing the path takes the preview away", async ({ canvas }) => {
			await armTool(canvas, "Polyline");
			await canvas.clickAt({ x: 300, y: 300 });
			await canvas.clickAt({ x: 500, y: 320 });
			await moveTo(canvas, { x: 450, y: 500 });
			await expect(ghostOf(canvas)).toHaveCount(1);

			await canvas.page.keyboard.press("Enter");
			await expect(previewOf(canvas)).toHaveCount(0);
			await expect(canvas.snapGuides("x")).toHaveCount(0);
		});
	});
});
