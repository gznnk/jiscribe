import { test, expect } from "../../fixtures";

/**
 * Driver self-test for CanvasDriver's readings of where a selection's frame and
 * an object's drawn box are, and of what is selected.
 */
test.describe("driver: frame and selection readings", () => {
	test("reads the transform frame's corners off the corner handles, and null with nothing selected", async ({
		canvas,
	}) => {
		await canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });

		await expect
			.poll(() => canvas.transformFrameCorners())
			.toEqual({
				topLeft: { x: 400, y: 200 },
				topRight: { x: 600, y: 200 },
				bottomRight: { x: 600, y: 320 },
				bottomLeft: { x: 400, y: 320 },
			});

		await canvas.deselect();
		expect(await canvas.transformFrameCorners()).toBeNull();
	});

	test("reads a rotated shape's turned corners, not the upright box around them", async ({
		canvas,
	}) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);
		expect(await canvas.drawnCorners(id)).toEqual([
			{ x: 400, y: 200 },
			{ x: 600, y: 200 },
			{ x: 600, y: 320 },
			{ x: 400, y: 320 },
		]);

		await canvas.dragTransformHandle("rotation", { x: 640, y: 400 });
		await expect
			.poll(async () => {
				const [topLeft, topRight] = await canvas.drawnCorners(id);
				return Math.abs(topRight.y - topLeft.y);
			})
			.toBeGreaterThan(20);

		// The turned box keeps its side lengths, which the upright box around it
		// would not.
		const [topLeft, topRight, bottomRight] = await canvas.drawnCorners(id);
		expect(
			Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y),
		).toBeCloseTo(200, 0);
		expect(
			Math.hypot(bottomRight.x - topRight.x, bottomRight.y - topRight.y),
		).toBeCloseTo(120, 0);
	});

	test("reads the selected ids, and none after deselecting", async ({
		canvas,
	}) => {
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);

		await expect.poll(() => canvas.selectedObjectIds()).toEqual([id]);

		await canvas.deselect();
		expect(await canvas.selectedObjectIds()).toEqual([]);
	});
});
