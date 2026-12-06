import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * The figure: a region of a flow holding shapes placed freely inside it. Guarded
 * behavior:
 *
 * - it is drawn across the flow's inner width at the height the document states, and
 *   what follows it is stacked below it; one holding nothing draws a dashed placeholder
 *   on its box
 * - a press on its shape picks the flow, then the figure, then the shape; a press on
 *   its empty area picks the flow, then the figure
 * - it offers its bottom handle alone, which lengthens it and pushes what follows
 *   down, the shapes it holds staying where they are
 * - a shape it holds is dragged freely, the stack staying as it was
 * - a shape dragged and let go over it goes into it, its box outlined on the way;
 *   one it holds let go over no figure goes out to the top level
 * - a shape dragged off the shape library and let go over it lands in it
 * - shapes it holds, selected, are laid out by the layout command, staying in it
 * - deleting it takes what it holds with it
 * - the sidebar types its height alone
 */

type HarnessWindow = {
	__setHarnessDoc?: (docText: string) => void;
	__canvasHandle?: { selection: { getSelectedIds: () => string[] } } | null;
};

type Box = { x: number; y: number; width: number; height: number };

const FLOW = { x: 100, y: 80, width: 400, padding: 20, gap: 16 };
const INNER_WIDTH = FLOW.width - 2 * FLOW.padding;
const FIGURE_HEIGHT = 160;

/**
 * A flow holding a text, a figure of `rect-1`, `rect-3` and `rect-4` (the last two
 * joined by a connector), an empty figure and a closing text, all at 0; right of
 * the flow, the top-level `rect-top`.
 */
const figureDocText = JSON.stringify({
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			...FLOW,
			children: [
				{ id: "text-1", type: "text", x: 0, y: 0, text: "Heading" },
				{
					id: "figure-1",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: FIGURE_HEIGHT,
					children: [
						{
							id: "rect-1",
							type: "rect",
							x: 160,
							y: 140,
							width: 80,
							height: 40,
						},
						{
							id: "rect-3",
							type: "rect",
							x: 160,
							y: 40,
							width: 60,
							height: 30,
						},
						{
							id: "rect-4",
							type: "rect",
							x: 260,
							y: 40,
							width: 60,
							height: 30,
						},
					],
				},
				{
					id: "figure-2",
					type: "figure",
					x: 0,
					y: 0,
					width: 10,
					height: 60,
					children: [],
				},
				{ id: "text-2", type: "text", x: 0, y: 0, text: "Closing" },
			],
		},
		{
			id: "link-1",
			type: "connector",
			source: { owner: { id: "rect-3" }, anchor: { kind: "center" } },
			target: { owner: { id: "rect-4" }, anchor: { kind: "center" } },
		},
		{ id: "rect-top", type: "rect", x: 560, y: 100, width: 60, height: 40 },
	],
});

const loadFigureDoc = async (canvas: CanvasDriver): Promise<void> => {
	await canvas.page.evaluate((text) => {
		const hook = (window as unknown as HarnessWindow).__setHarnessDoc;
		if (!hook) {
			throw new Error(
				"__setHarnessDoc is undefined (harness hook not installed)",
			);
		}
		hook(text);
	}, figureDocText);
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

/** Within 2px: drawn boxes are read off the DOM, which rounds. */
const expectNear = (actual: number, expected: number): void => {
	expect(
		Math.abs(actual - expected),
		`${actual} against ${expected}`,
	).toBeLessThanOrEqual(2);
};

/** Presses `point` once per id, 10px apart, expecting each id selected in turn. */
const drillAt = async (
	canvas: CanvasDriver,
	point: { x: number; y: number },
	ids: readonly string[],
): Promise<void> => {
	for (const [index, id] of ids.entries()) {
		await canvas.clickAt({ x: point.x + index * 10, y: point.y });
		await expect.poll(() => selectedIds(canvas.page)).toEqual([id]);
	}
};

/** A point on the figure's empty area, left of the rects it holds. */
const emptyPointOf = (figure: Box) => ({ x: figure.x + 20, y: figure.y + 20 });

test.describe("figure", () => {
	test("is drawn across the flow's inner width and stacked like any child", async ({
		canvas,
	}) => {
		await loadFigureDoc(canvas);
		const flow = await boxOf(canvas, "flow-1");
		const text = await boxOf(canvas, "text-1");
		const figure = await boxOf(canvas, "figure-1");
		const empty = await boxOf(canvas, "figure-2");
		const closing = await boxOf(canvas, "text-2");

		expectNear(figure.x, flow.x + FLOW.padding);
		expectNear(figure.width, INNER_WIDTH);
		expectNear(figure.height, FIGURE_HEIGHT);
		expectNear(figure.y, text.y + text.height + FLOW.gap);
		expectNear(empty.y, figure.y + FIGURE_HEIGHT + FLOW.gap);
		expectNear(closing.y, empty.y + empty.height + FLOW.gap);

		// The empty one draws a dashed placeholder on its very box.
		const placeholder = canvas
			.objectById("figure-2")
			.locator("xpath=following-sibling::*[1]");
		await expect(placeholder).toBeVisible();
		expect(
			await placeholder.evaluate(
				(element) => getComputedStyle(element).strokeDasharray,
			),
		).not.toBe("none");
		await expect(
			canvas.objectById("figure-1").locator("xpath=following-sibling::*"),
		).toHaveCount(0);
	});

	test("drills through the flow and the figure to its shape", async ({
		canvas,
	}) => {
		await loadFigureDoc(canvas);

		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-1")), [
			"flow-1",
			"figure-1",
			"rect-1",
		]);

		await canvas.deselect();
		await drillAt(canvas, emptyPointOf(await boxOf(canvas, "figure-1")), [
			"flow-1",
			"figure-1",
		]);
	});

	test("offers its bottom handle alone, which lengthens it and pushes what follows down", async ({
		canvas,
	}) => {
		await loadFigureDoc(canvas);
		const figure = await boxOf(canvas, "figure-1");
		const heldBefore = await boxOf(canvas, "rect-1");
		const followingBefore = await boxOf(canvas, "figure-2");
		await drillAt(canvas, emptyPointOf(figure), ["flow-1", "figure-1"]);

		await expect
			.poll(async () =>
				(await canvas.visibleControlIds()).filter((descriptor) =>
					descriptor.startsWith("transform/"),
				),
			)
			.toEqual(["transform/resize:bottomCenter"]);

		const handle = {
			x: figure.x + figure.width / 2,
			y: figure.y + figure.height,
		};
		await canvas.drag(handle, { x: handle.x + 40, y: handle.y + 60 });

		await expect
			.poll(async () => (await boxOf(canvas, "figure-1")).height)
			.toBeGreaterThan(FIGURE_HEIGHT + 50);
		const after = await boxOf(canvas, "figure-1");
		expectNear(after.y, figure.y);
		expectNear(after.x, figure.x);
		expectNear(after.width, figure.width);
		expectNear(
			(await boxOf(canvas, "figure-2")).y - followingBefore.y,
			after.height - figure.height,
		);
		expect(await boxOf(canvas, "rect-1")).toEqual(heldBefore);
	});

	test("lets a shape it holds move freely, the stack staying as it was", async ({
		canvas,
	}) => {
		await loadFigureDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const followingBefore = await boxOf(canvas, "figure-2");
		const from = centerOf(rectBefore);
		await drillAt(canvas, from, ["flow-1", "figure-1", "rect-1"]);

		// Let go inside the figure's box, so it stays in the figure.
		await canvas.drag(from, { x: from.x + 60, y: from.y - 50 });

		await expect
			.poll(async () => (await boxOf(canvas, "rect-1")).x - rectBefore.x)
			.toBeGreaterThan(58);
		// Snapping may take a few px off the way up.
		expect((await boxOf(canvas, "rect-1")).y - rectBefore.y).toBeLessThan(-40);
		expectNear((await boxOf(canvas, "figure-1")).height, FIGURE_HEIGHT);
		expectNear((await boxOf(canvas, "figure-2")).y, followingBefore.y);
		await canvas.deselect();
		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-1")), [
			"flow-1",
			"figure-1",
			"rect-1",
		]);
	});

	test("takes a top-level shape let go over it, outlining its box on the way", async ({
		canvas,
	}) => {
		await loadFigureDoc(canvas);
		const figure = await boxOf(canvas, "figure-2");
		const from = centerOf(await boxOf(canvas, "rect-top"));
		const to = centerOf(figure);
		const outline = canvas.page.getByTestId("figure-drop-outline");

		await canvas.dragInspecting(from, to, async () => {
			await expect(outline).toBeVisible();
			const outlineBox = await outline.boundingBox();
			if (!outlineBox) {
				throw new Error("cannot read the outline's box");
			}
			const outlined = {
				...canvas.toContent({ x: outlineBox.x, y: outlineBox.y }),
				width: outlineBox.width,
				height: outlineBox.height,
			};
			// The stroke straddles the box's edges.
			expectNear(outlined.x + outlined.width / 2, figure.x + figure.width / 2);
			expectNear(
				outlined.y + outlined.height / 2,
				figure.y + figure.height / 2,
			);
			expectNear(outlined.width, figure.width);
		});
		await expect(outline).toHaveCount(0);

		await canvas.deselect();
		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-top")), [
			"flow-1",
			"figure-2",
			"rect-top",
		]);
		expectNear((await boxOf(canvas, "figure-2")).height, figure.height);
	});

	test("lets a shape it holds out to the top level when let go over no figure", async ({
		canvas,
	}) => {
		await loadFigureDoc(canvas);
		const from = centerOf(await boxOf(canvas, "rect-1"));
		await drillAt(canvas, from, ["flow-1", "figure-1", "rect-1"]);
		const to = { x: 640, y: 420 };

		await canvas.dragInspecting(from, to, async () => {
			await expect(canvas.page.getByTestId("figure-drop-outline")).toHaveCount(
				0,
			);
		});

		await canvas.deselect();
		await canvas.clickAt(centerOf(await boxOf(canvas, "rect-1")));
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["rect-1"]);
		expectNear((await boxOf(canvas, "figure-1")).height, FIGURE_HEIGHT);
	});

	test("takes a shape dragged off the shape library and let go over it", async ({
		canvas,
	}) => {
		await loadFigureDoc(canvas);
		await canvas.openStencilLibrary();
		const page = canvas.page;
		const item = await page
			.locator(selectors.stencilLibraryPanelItem("rect"))
			.boundingBox();
		const figure = await canvas.objectById("figure-2").boundingBox();
		if (!item || !figure) {
			throw new Error("cannot read the item's or the figure's box");
		}

		await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
		await page.mouse.down();
		await page.mouse.move(
			figure.x + figure.width / 2,
			figure.y + figure.height / 2,
			{ steps: 10 },
		);
		await expect(page.getByTestId("figure-drop-outline")).toBeVisible();
		await page.mouse.up();

		await expect.poll(() => selectedIds(page)).toHaveLength(1);
		const [placedId] = await selectedIds(page);
		await canvas.deselect();
		await drillAt(canvas, centerOf(await boxOf(canvas, placedId)), [
			"flow-1",
			"figure-2",
			placedId,
		]);
	});

	test("lays out the shapes it holds that are selected, keeping them in it", async ({
		canvas,
	}) => {
		await loadFigureDoc(canvas);
		await canvas.openPropertyPanel();
		const figureBefore = await boxOf(canvas, "figure-1");
		const followingBefore = await boxOf(canvas, "figure-2");
		const sourceBefore = await boxOf(canvas, "rect-3");
		await drillAt(canvas, centerOf(sourceBefore), [
			"flow-1",
			"figure-1",
			"rect-3",
		]);
		await canvas.shiftClickAt(centerOf(await boxOf(canvas, "rect-4")));
		await expect
			.poll(async () => (await selectedIds(canvas.page)).sort())
			.toEqual(["rect-3", "rect-4"]);

		await canvas.page
			.locator(selectors.propertyPanelCommand("layoutTopToBottom"))
			.click();

		// Joined source above target, one column.
		await expect
			.poll(
				async () =>
					(await boxOf(canvas, "rect-4")).y - (await boxOf(canvas, "rect-3")).y,
			)
			.toBeGreaterThan(30);
		expect(await boxOf(canvas, "figure-1")).toEqual(figureBefore);
		expect(await boxOf(canvas, "figure-2")).toEqual(followingBefore);
		await canvas.deselect();
		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-4")), [
			"flow-1",
			"figure-1",
			"rect-4",
		]);
	});

	test("takes what it holds with it when it is deleted", async ({ canvas }) => {
		await loadFigureDoc(canvas);
		const figure = await boxOf(canvas, "figure-1");
		await drillAt(canvas, emptyPointOf(figure), ["flow-1", "figure-1"]);

		await canvas.deleteSelection();

		await expect(canvas.objectById("figure-1")).toHaveCount(0);
		await expect(canvas.objectById("rect-1")).toHaveCount(0);
		await expect
			.poll(async () => (await boxOf(canvas, "figure-2")).y)
			.toBeLessThan(figure.y + 2);
	});

	test("lets the sidebar type its height alone", async ({ canvas }) => {
		await loadFigureDoc(canvas);
		await canvas.openPropertyPanel();
		const field = (name: string) =>
			canvas.page.getByTestId(`property-field:${name}`);

		await drillAt(canvas, emptyPointOf(await boxOf(canvas, "figure-1")), [
			"flow-1",
			"figure-1",
		]);
		for (const name of ["x", "y", "width"]) {
			await expect(field(name)).toHaveAttribute("readonly", "");
		}
		await expect(field("height")).not.toHaveAttribute("readonly", "");
	});
});
