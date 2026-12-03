import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";

/**
 * Viewport culling (#212).
 *
 * Shapes that do not intersect the visible rect (viewport plus margin) are not
 * rendered into the DOM.
 * - A shape panned off screen drops out of the DOM and is redrawn once brought
 *   back into view
 * - A group is judged by its members, one by one: members off screen drop out
 *   while the ones on screen stay, even though the group's frame reaches the
 *   screen
 * - Export clones the live SVG, so it suspends culling to include off-screen
 *   shapes in the output and resumes culling afterwards
 */

const findObject = async (canvas: CanvasDriver, id: string) =>
	(await canvas.captureObjects()).find((obj) => obj.id === id);

test("drops off-screen shapes from the DOM and redraws them when brought back into view", async ({
	canvas,
}) => {
	const id = await canvas.drawShape(
		"Rectangle",
		{ x: 150, y: 120 },
		{ x: 400, y: 260 },
	);
	await canvas.deselect();
	const before = await findObject(canvas, id);
	expect(before).toBeDefined();

	// Pan 650px left: the shape (right edge at x=400) passes the culling margin and goes off screen.
	await canvas.middleDrag({ x: 800, y: 400 }, { x: 150, y: 400 });
	await expect
		.poll(async () => (await findObject(canvas, id)) === undefined, {
			message: "the off-screen shape drops out of the DOM",
		})
		.toBe(true);

	// Back to the original view: it is redrawn with an unchanged transform.
	await canvas.middleDrag({ x: 150, y: 400 }, { x: 800, y: 400 });
	await expect
		.poll(async () => (await findObject(canvas, id))?.transform ?? null, {
			message: "the shape brought back into view is redrawn",
		})
		.toBe(before!.transform);
});

/** Draws two rectangles, groups them and deselects; returns the members' ids. */
const drawGroupedPair = async (
	canvas: CanvasDriver,
	first: { from: { x: number; y: number }; to: { x: number; y: number } },
	second: { from: { x: number; y: number }; to: { x: number; y: number } },
): Promise<[string, string]> => {
	const firstId = await canvas.drawShape("Rectangle", first.from, first.to);
	await canvas.deselect();
	const secondId = await canvas.drawShape("Rectangle", second.from, second.to);
	await canvas.selectAll();
	await canvas.group();
	const selectedIds = await canvas.selectedObjectIds();
	expect(selectedIds, "the group alone is selected").toHaveLength(1);
	expect([firstId, secondId]).not.toContain(selectedIds[0]);
	await canvas.deselect();
	return [firstId, secondId];
};

test("drops a group's members from the DOM once the group is off screen and redraws them when it is back", async ({
	canvas,
}) => {
	const [upperId, lowerId] = await drawGroupedPair(
		canvas,
		{ from: { x: 150, y: 120 }, to: { x: 400, y: 260 } },
		{ from: { x: 150, y: 320 }, to: { x: 400, y: 460 } },
	);
	const upperBefore = await findObject(canvas, upperId);
	const lowerBefore = await findObject(canvas, lowerId);
	expect(upperBefore).toBeDefined();
	expect(lowerBefore).toBeDefined();

	// Pan 650px left: the whole group (right edge at x=400) passes the culling margin.
	await canvas.middleDrag({ x: 800, y: 400 }, { x: 150, y: 400 });
	await expect
		.poll(
			async () =>
				[
					await findObject(canvas, upperId),
					await findObject(canvas, lowerId),
				].every((obj) => obj === undefined),
			{ message: "both members of the off-screen group drop out of the DOM" },
		)
		.toBe(true);

	await canvas.middleDrag({ x: 150, y: 400 }, { x: 800, y: 400 });
	await expect
		.poll(
			async () => [
				(await findObject(canvas, upperId))?.transform ?? null,
				(await findObject(canvas, lowerId))?.transform ?? null,
			],
			{ message: "both members are redrawn once the group is back in view" },
		)
		.toEqual([upperBefore!.transform, lowerBefore!.transform]);
});

test("draws only the members on screen of a group straddling the viewport edge", async ({
	canvas,
}) => {
	// The group's frame spans x 150..950, so it stays on screen through the pan below.
	const [nearId, farId] = await drawGroupedPair(
		canvas,
		{ from: { x: 150, y: 120 }, to: { x: 400, y: 260 } },
		{ from: { x: 750, y: 120 }, to: { x: 950, y: 260 } },
	);
	const nearBefore = await findObject(canvas, nearId);
	expect(nearBefore).toBeDefined();

	// Pan 650px left: the near member (right edge at x=400) goes off screen while
	// the far one (now at x 100..300) stays on it.
	await canvas.middleDrag({ x: 800, y: 400 }, { x: 150, y: 400 });
	await expect
		.poll(async () => (await findObject(canvas, nearId)) === undefined, {
			message: "the member off screen drops out of the DOM",
		})
		.toBe(true);
	expect(
		await findObject(canvas, farId),
		"the member on screen stays drawn",
	).toBeDefined();

	await canvas.middleDrag({ x: 150, y: 400 }, { x: 800, y: 400 });
	await expect
		.poll(async () => (await findObject(canvas, nearId))?.transform ?? null, {
			message: "the member brought back into view is redrawn",
		})
		.toBe(nearBefore!.transform);
});

test("includes culled off-screen shapes in the export", async ({
	canvas,
	page,
}) => {
	const id = await canvas.drawShape(
		"Rectangle",
		{ x: 150, y: 120 },
		{ x: 400, y: 260 },
	);
	await canvas.deselect();

	// Pan to get the shape culled, then export.
	await canvas.middleDrag({ x: 800, y: 400 }, { x: 150, y: 400 });
	await expect
		.poll(async () => (await findObject(canvas, id)) === undefined, {
			message: "the off-screen shape drops out of the DOM",
		})
		.toBe(true);

	await canvas.openContextMenu({ x: 700, y: 500 });
	await canvas.clickContextMenuCommand("export");
	await expect(page.getByTestId("export-dialog")).toBeVisible();
	await page.getByTestId("export-dialog:format-svg").check();

	const downloadPromise = page.waitForEvent("download");
	await page.getByTestId("export-dialog:submit").click();
	const download = await downloadPromise;
	const chunks: Buffer[] = [];
	for await (const chunk of await download.createReadStream()) {
		chunks.push(chunk as Buffer);
	}
	const svgText = Buffer.concat(chunks).toString("utf-8");

	// The fit-to-content export contains the shape that was culled from the DOM.
	expect(svgText).toContain(`data-id="${id}"`);

	// Culling is back after the export: the off-screen shape stays out of the DOM.
	await expect
		.poll(async () => (await findObject(canvas, id)) === undefined, {
			message: "culling is still in effect after the export",
		})
		.toBe(true);
});
