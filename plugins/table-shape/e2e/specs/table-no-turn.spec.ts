import { test, expect, selectors } from "@jiscribe/canvas-sdk/testing/e2e";
import type { CanvasDriver } from "@jiscribe/canvas-sdk/testing/e2e";

import { cellCenter, tableOutlineRect } from "../support/tableDom";

/**
 * A table is never turned (it declares no `turnAndFlip`), and neither is a selection
 * holding one: no rotation knob is drawn for it, while the resize handles stay.
 */

/**
 * Places a table, draws a rectangle clear above it, and selects the two together.
 *
 * @returns The table's object id, both shapes left selected
 */
async function selectTableWithRectAbove(canvas: CanvasDriver): Promise<string> {
	const tableId = await canvas.placeShape("Table");
	const table = await tableOutlineRect(canvas, tableId);
	await canvas.deselect();

	const from = canvas.toContent({ x: table.x + 10, y: table.y - 180 });
	const to = canvas.toContent({ x: table.x + 90, y: table.y - 100 });
	await canvas.drawShape("Rectangle", from, to);
	await canvas.deselect();

	await canvas.selectAt(await cellCenter(canvas, tableId, "r0c0"));
	await canvas.ctrlClickAt(
		canvas.toContent({ x: table.x + 50, y: table.y - 140 }),
	);
	return tableId;
}

const rotationKnob = (canvas: CanvasDriver) =>
	canvas.page.locator(selectors.transformControl("rotation"));

const resizeHandle = (canvas: CanvasDriver) =>
	canvas.page.locator(selectors.transformControl("bottomRight"));

test.describe("a table is never turned", () => {
	test("draws no rotation knob for a table on its own", async ({ canvas }) => {
		await canvas.placeShape("Table");

		await expect(resizeHandle(canvas)).toBeVisible();
		await expect(rotationKnob(canvas)).toHaveCount(0);
	});

	test("draws none for a multi-selection holding one", async ({ canvas }) => {
		await selectTableWithRectAbove(canvas);

		await expect.poll(() => canvas.selectedObjectIds()).toHaveLength(2);
		await expect(resizeHandle(canvas)).toBeVisible();
		await expect(rotationKnob(canvas)).toHaveCount(0);
	});

	test("draws none for a group holding one", async ({ canvas }) => {
		await selectTableWithRectAbove(canvas);
		await canvas.group();

		await expect.poll(() => canvas.selectedObjectIds()).toHaveLength(1);
		await expect(resizeHandle(canvas)).toBeVisible();
		await expect(rotationKnob(canvas)).toHaveCount(0);
	});

	test("still draws one for a rectangle on its own", async ({ canvas }) => {
		await canvas.drawShape(
			"Rectangle",
			canvas.toContent({ x: 300, y: 200 }),
			canvas.toContent({ x: 400, y: 260 }),
		);

		await expect(rotationKnob(canvas)).toBeVisible();
	});
});
