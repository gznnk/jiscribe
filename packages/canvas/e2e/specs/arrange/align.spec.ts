import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * The align and distribute commands from the properties sidebar's Arrange section,
 * the one place a person reaches them.
 */

type Box = { x: number; y: number; width: number; height: number };

const SIDEBAR_COMMAND_IDS = [
	"alignLeft",
	"alignHorizontalCenter",
	"alignRight",
	"alignTop",
	"alignVerticalCenter",
	"alignBottom",
	"distributeHorizontally",
	"distributeVertically",
];

/** Three rectangles of different sizes, staggered on both axes; returns their ids. */
async function drawStaggered(canvas: CanvasDriver): Promise<string[]> {
	const ids: string[] = [];
	for (const [from, to] of [
		[
			{ x: 200, y: 150 },
			{ x: 280, y: 190 },
		],
		[
			{ x: 260, y: 230 },
			{ x: 420, y: 290 },
		],
		[
			{ x: 230, y: 420 },
			{ x: 290, y: 450 },
		],
	]) {
		ids.push(await canvas.drawShape("Rectangle", from, to));
		await canvas.deselect();
	}
	return ids;
}

async function boxOf(canvas: CanvasDriver, id: string): Promise<Box> {
	const box = await canvas.objectById(id).boundingBox();
	if (!box) {
		throw new Error(`cannot get the position of the shape ${id}`);
	}
	return box;
}

const boxesOf = (canvas: CanvasDriver, ids: string[]): Promise<Box[]> =>
	Promise.all(ids.map((id) => boxOf(canvas, id)));

/** The gaps between consecutive boxes, ordered top to bottom. */
const verticalGapsOf = (boxes: Box[]): number[] => {
	const ordered = [...boxes].sort((a, b) => a.y - b.y);
	return ordered
		.slice(1)
		.map((box, index) => box.y - (ordered[index].y + ordered[index].height));
};

test.describe("align and distribute", () => {
	test("aligns the left edges, spaces the shapes evenly, and undoes each press", async ({
		canvas,
	}) => {
		const ids = await drawStaggered(canvas);
		await canvas.openPropertyPanel();
		await canvas.selectAll();
		const drawn = await boxesOf(canvas, ids);

		await canvas.page.click(selectors.propertyPanelCommand("alignLeft"));

		await expect
			.poll(async () => (await boxesOf(canvas, ids)).map(({ x }) => x))
			.toEqual(ids.map(() => Math.min(...drawn.map(({ x }) => x))));
		const aligned = await boxesOf(canvas, ids);
		expect(aligned.map(({ y }) => y)).toEqual(drawn.map(({ y }) => y));

		await canvas.page.click(
			selectors.propertyPanelCommand("distributeVertically"),
		);

		await expect
			.poll(async () => {
				const [upper, lower] = verticalGapsOf(await boxesOf(canvas, ids));
				return Math.abs(upper - lower);
			})
			.toBeLessThan(0.5);
		const distributed = await boxesOf(canvas, ids);
		expect(distributed.map(({ x }) => x)).toEqual(aligned.map(({ x }) => x));

		await canvas.undo();
		await expect.poll(() => boxesOf(canvas, ids)).toEqual(aligned);
		await canvas.undo();
		await expect.poll(() => boxesOf(canvas, ids)).toEqual(drawn);
	});

	test("disables every button with one shape selected", async ({ canvas }) => {
		// A shape is selected as it is drawn.
		const id = await canvas.drawShape(
			"Rectangle",
			{ x: 200, y: 150 },
			{ x: 280, y: 190 },
		);
		await canvas.openPropertyPanel();
		await expect.poll(() => canvas.selectedObjectIds()).toEqual([id]);

		for (const commandId of SIDEBAR_COMMAND_IDS) {
			await expect(
				canvas.page.locator(selectors.propertyPanelCommand(commandId)),
			).toBeDisabled();
		}
	});
});
