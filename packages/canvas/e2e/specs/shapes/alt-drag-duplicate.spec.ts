import { test, expect } from "../../fixtures";

/**
 * Guards that a move drag started with Alt held drags a copy of the shape and
 * leaves the original in place, as one undoable edit. The Alt is read from the
 * real pointer events, which the unit tests cannot reach.
 *
 * zoom=1 and the drop far from the original, so nothing snaps and the copy's
 * center lands on the drag delta exactly.
 */
test.describe("Alt drag duplicates", () => {
	test("drops a copy where the drag ends, leaves the original, and undoes in one step", async ({
		canvas,
	}) => {
		// 200 x 120 rect centered at (500,260).
		const srcId = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);

		await canvas.page.keyboard.down("Alt");
		try {
			await canvas.drag({ x: 500, y: 260 }, { x: 700, y: 460 });
		} finally {
			await canvas.page.keyboard.up("Alt");
		}

		await expect
			.poll(async () => (await canvas.captureObjects()).length)
			.toBe(2);
		const objects = await canvas.captureObjects();
		const copy = objects.find((object) => object.id !== srcId);
		expect(objects.find((object) => object.id === srcId)?.transform).toBe(
			"matrix(1, 0, 0, 1, 500, 260)",
		);
		expect(copy?.transform).toBe("matrix(1, 0, 0, 1, 700, 460)");

		await canvas.undo();
		await expect
			.poll(async () => (await canvas.captureObjects()).map(({ id }) => id))
			.toEqual([srcId]);
		expect(await canvas.objectById(srcId).getAttribute("transform")).toBe(
			"matrix(1, 0, 0, 1, 500, 260)",
		);
	});

	test("copies nothing when a short drag snaps the copy back onto the original", async ({
		canvas,
	}) => {
		// 200 x 120 rect centered at (500,260), alone on the canvas.
		const srcId = await canvas.drawShape(
			"Rectangle",
			{ x: 400, y: 200 },
			{ x: 600, y: 320 },
		);

		// 5px: past the 3px drag threshold, within the 8px snap to the original.
		await canvas.page.keyboard.down("Alt");
		try {
			await canvas.drag({ x: 500, y: 260 }, { x: 505, y: 260 });
		} finally {
			await canvas.page.keyboard.up("Alt");
		}

		await expect
			.poll(async () => (await canvas.captureObjects()).map(({ id }) => id))
			.toEqual([srcId]);
		expect(await canvas.objectById(srcId).getAttribute("transform")).toBe(
			"matrix(1, 0, 0, 1, 500, 260)",
		);
	});
});
