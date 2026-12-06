import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * A flow's "+": what a person adds to a flow by hand with. Guarded behavior:
 *
 * - a flow selected alone shows one "+" per place a child can be put in, outside
 *   its left edge, and none while one of its children is selected
 * - Paragraph puts an empty text in at the place pressed and opens its editor; what
 *   is typed stacks there, pushing what follows down, and one undo takes it all back
 * - Paragraph left empty, by Escape or by a press elsewhere, puts nothing in, the
 *   press choosing what is selected
 * - Figure puts an empty figure of the created height in and selects it
 * - a drag from a "+" moves nothing
 */

type HarnessWindow = {
	__setHarnessDoc?: (docText: string) => void;
	__canvasHandle?: { selection: { getSelectedIds: () => string[] } } | null;
};

type Box = { x: number; y: number; width: number; height: number };

const FLOW = { x: 100, y: 80, width: 400, padding: 20, gap: 16 };
const FIGURE_HEIGHT = 100;
/** FIGURE_CREATED_HEIGHT of the document layer. */
const FIGURE_CREATED_HEIGHT = 240;
const KNOWN_IDS = ["flow-1", "text-1", "figure-1", "text-2"];

/** A flow stacking a text, an empty figure and a text, all at 0. */
const flowDocText = JSON.stringify({
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			...FLOW,
			fill: "#ffffff",
			children: [
				{ id: "text-1", type: "text", x: 0, y: 0, text: "Opening" },
				{
					id: "figure-1",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: FIGURE_HEIGHT,
					children: [],
				},
				{ id: "text-2", type: "text", x: 0, y: 0, text: "Closing" },
			],
		},
	],
});

const loadFlowDoc = async (canvas: CanvasDriver): Promise<void> => {
	await canvas.page.evaluate((text) => {
		const hook = (window as unknown as HarnessWindow).__setHarnessDoc;
		if (!hook) {
			throw new Error(
				"__setHarnessDoc is undefined (harness hook not installed)",
			);
		}
		hook(text);
	}, flowDocText);
	await expect(canvas.objectById("text-2")).toHaveCount(1);
};

/** The drawn box of the element carrying `id`, in content coordinates. */
const boxOf = async (canvas: CanvasDriver, id: string): Promise<Box> => {
	const box = await canvas.objectById(id).boundingBox();
	if (!box) {
		throw new Error(`cannot read the box of ${id}`);
	}
	const topLeft = canvas.toContent({ x: box.x, y: box.y });
	return { ...topLeft, width: box.width, height: box.height };
};

const centerOf = (box: Box) => ({
	x: box.x + box.width / 2,
	y: box.y + box.height / 2,
});

const selectedIds = (page: Page): Promise<string[]> =>
	page.evaluate(
		() =>
			(
				window as unknown as HarnessWindow
			).__canvasHandle?.selection.getSelectedIds() ?? [],
	);

/** The ids of the objects the document holds beyond the ones it was loaded with. */
const addedIds = async (canvas: CanvasDriver): Promise<string[]> =>
	(await canvas.captureObjects())
		.map(({ id }) => id)
		.filter((id): id is string => id !== null && !KNOWN_IDS.includes(id));

/** Within 2px: drawn boxes are read off the DOM, which rounds. */
const expectNear = (actual: number, expected: number): void => {
	expect(
		Math.abs(actual - expected),
		`${actual} against ${expected}`,
	).toBeLessThanOrEqual(2);
};

/** A point on the flow's padding, clear of every "+" (which sit outside the flow). */
const flowPaddingPoint = { x: FLOW.x + 8, y: FLOW.y + 8 };

const selectFlow = async (canvas: CanvasDriver): Promise<void> => {
	await canvas.clickAt(flowPaddingPoint);
	await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);
};

/** The command each item of the "+" menu runs. */
const INSERT_COMMAND_IDS = {
	text: "insertFlowParagraph",
	figure: "insertFlowFigure",
} as const;

/** Presses the "+" at `index`, then the menu item putting in `childType`. */
const insertAt = async (
	canvas: CanvasDriver,
	index: number,
	childType: "text" | "figure",
): Promise<void> => {
	await canvas.page.locator(selectors.flowInsertControlAt(index)).click();
	const items = canvas.page.locator(selectors.contextMenuAny);
	await expect(items).toHaveCount(2);
	await canvas.page.click(
		selectors.contextMenuCommand(INSERT_COMMAND_IDS[childType]),
	);
};

test.describe("flow insert", () => {
	test("shows one + per place outside the left edge of a flow selected alone, and none for a selected child", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await selectFlow(canvas);

		const plus = canvas.page.locator(selectors.flowInsertControl);
		await expect(plus).toHaveCount(4);
		const flow = await boxOf(canvas, "flow-1");
		for (const box of await plus.evaluateAll((elements) =>
			elements.map((element) => element.getBoundingClientRect().right),
		)) {
			expect(canvas.toContent({ x: box, y: 0 }).x).toBeLessThan(flow.x);
		}

		await canvas.clickAt(centerOf(await boxOf(canvas, "text-1")));
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["text-1"]);
		await expect(plus).toHaveCount(0);
	});

	test("puts a paragraph in at the + pressed, where what is typed pushes the rest down, and one undo takes it back", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const figureBefore = await boxOf(canvas, "figure-1");
		await selectFlow(canvas);

		await insertAt(canvas, 1, "text");
		await canvas.waitForTextEditor();
		await canvas.page.keyboard.type("Inserted paragraph");
		await canvas.commitText();

		const [newId] = await addedIds(canvas);
		expect(newId).toBeDefined();
		const opening = await boxOf(canvas, "text-1");
		const inserted = await boxOf(canvas, newId);
		const figure = await boxOf(canvas, "figure-1");
		expectNear(inserted.x, FLOW.x + FLOW.padding);
		expectNear(inserted.y, opening.y + opening.height + FLOW.gap);
		expectNear(figure.y, inserted.y + inserted.height + FLOW.gap);
		expect(figure.y).toBeGreaterThan(figureBefore.y + 10);
		expect(
			(await canvas.drawnTextRuns(newId)).map(({ text }) => text).join(""),
		).toBe("Inserted paragraph");

		await canvas.undo();
		await expect(canvas.objectById(newId)).toHaveCount(0);
		await expect
			.poll(async () => (await boxOf(canvas, "figure-1")).y)
			.toBe(figureBefore.y);
	});

	test("puts a figure of the created height in at the + pressed, selected", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await selectFlow(canvas);

		await insertAt(canvas, 3, "figure");

		await expect.poll(() => addedIds(canvas)).toHaveLength(1);
		const [newId] = await addedIds(canvas);
		await expect.poll(() => selectedIds(canvas.page)).toEqual([newId]);
		const closing = await boxOf(canvas, "text-2");
		const figure = await boxOf(canvas, newId);
		expectNear(figure.height, FIGURE_CREATED_HEIGHT);
		expectNear(figure.width, FLOW.width - 2 * FLOW.padding);
		expectNear(figure.y, closing.y + closing.height + FLOW.gap);
		const flow = await boxOf(canvas, "flow-1");
		expectNear(flow.y + flow.height, figure.y + figure.height + FLOW.padding);
	});

	test("puts nothing in when the paragraph is left empty with Escape, the flow selected again", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await selectFlow(canvas);

		await insertAt(canvas, 0, "text");
		await canvas.waitForTextEditor();
		await expect.poll(() => addedIds(canvas)).toHaveLength(1);
		await canvas.cancelText();

		await expect.poll(() => addedIds(canvas)).toEqual([]);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);
		await expect(canvas.page.locator(selectors.flowInsertControl)).toHaveCount(
			4,
		);
	});

	test("puts nothing in when the paragraph is left empty by a press elsewhere, which selects what it pressed", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await selectFlow(canvas);

		await insertAt(canvas, 2, "text");
		await canvas.waitForTextEditor();
		await canvas.commitText();

		await expect.poll(() => addedIds(canvas)).toEqual([]);
		await expect.poll(() => selectedIds(canvas.page)).toEqual([]);
	});

	test("moves nothing when a + is dragged", async ({ canvas }) => {
		await loadFlowDoc(canvas);
		await selectFlow(canvas);
		const flowBefore = await boxOf(canvas, "flow-1");

		const plusBox = await canvas.page
			.locator(selectors.flowInsertControlAt(1))
			.boundingBox();
		if (!plusBox) {
			throw new Error("cannot read the box of the +");
		}
		const from = canvas.toContent({
			x: plusBox.x + plusBox.width / 2,
			y: plusBox.y + plusBox.height / 2,
		});
		await canvas.drag(from, { x: from.x + 80, y: from.y + 60 });

		expect(await boxOf(canvas, "flow-1")).toEqual(flowBefore);
		expect(await selectedIds(canvas.page)).toEqual(["flow-1"]);
		expect(await canvas.contextMenuVisible()).toBe(false);
		expect(await addedIds(canvas)).toEqual([]);
	});
});
