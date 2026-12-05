import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * The flow: a column stacking its texts and figures top to bottom, its height and the
 * children's places worked out from what they hold. Guarded behavior:
 *
 * - it is drawn, and a document whose children all sit at 0 opens stacked at the
 *   inner left edge
 * - one stacking nothing draws a dashed placeholder inside its padding
 * - it draws the border it states, none when it states none, and none of its
 *   own under the pointer; the sidebar's Border color gives it one
 * - typing into a paragraph pushes what follows it down while the editor is
 *   open, to where the commit leaves it
 * - narrowing it re-wraps a paragraph and narrows a figure
 * - dragging it carries its children along, and what its figure holds
 * - deleting a child closes the stack up, and undo takes it back
 * - a press on a child picks the flow first and each next press one level
 *   further down, as in a group; a press on the padding picks the flow
 * - a marquee over all of its children picks the flow
 * - its own paragraph or figure does not move when dragged
 * - the handles, and the sidebar's fields for a child, offer only what the flow leaves free
 */

type HarnessWindow = {
	__setHarnessDoc?: (docText: string) => void;
	__canvasHandle?: { selection: { getSelectedIds: () => string[] } } | null;
};

type Box = { x: number; y: number; width: number; height: number };

const FLOW = { x: 100, y: 80, width: 400, padding: 20, gap: 16 };
const FIGURE_HEIGHT = 100;

const LONG_TEXT =
	"A paragraph long enough to wrap onto several lines once the column it sits in is narrowed by its edge";

/**
 * The flow's children, every one of them at 0: the layout puts them in place. The
 * figure holds `rect-1` and the group of `rect-2` and `rect-3`, placed against the
 * figure's own 0.
 */
const flowDocText = (firstText: string): string =>
	JSON.stringify({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				...FLOW,
				fill: "#ffffff",
				children: [
					{ id: "text-1", type: "text", x: 0, y: 0, text: firstText },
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
								x: 20,
								y: 10,
								width: 100,
								height: 40,
							},
							{
								id: "group-1",
								type: "group",
								children: [
									{
										id: "rect-2",
										type: "rect",
										x: 160,
										y: 10,
										width: 60,
										height: 40,
									},
									{
										id: "rect-3",
										type: "rect",
										x: 260,
										y: 50,
										width: 60,
										height: 40,
									},
								],
							},
						],
					},
					{ id: "text-2", type: "text", x: 300, y: 0, text: "Closing" },
				],
			},
		],
	});

const loadFlowDoc = async (
	canvas: CanvasDriver,
	firstText = "Short",
): Promise<void> => {
	await canvas.page.evaluate((text) => {
		const hook = (window as unknown as HarnessWindow).__setHarnessDoc;
		if (!hook) {
			throw new Error(
				"__setHarnessDoc is undefined (harness hook not installed)",
			);
		}
		hook(text);
	}, flowDocText(firstText));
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

/**
 * Presses `point` once for each of `ids`, each press 10px right of the last so
 * that two do not read as a double click, and expects each id selected in
 * turn: the drill-down through the flow. No press opens a text editor.
 */
const drillAt = async (
	canvas: CanvasDriver,
	point: { x: number; y: number },
	ids: readonly string[],
): Promise<void> => {
	for (const [index, id] of ids.entries()) {
		await canvas.clickAt({ x: point.x + index * 10, y: point.y });
		await expect.poll(() => selectedIds(canvas.page)).toEqual([id]);
	}
	await expect(canvas.page.locator(selectors.textEditor)).toHaveCount(0);
};

/** A point on the flow's padding, left of everything it stacks. */
const flowPaddingPoint = { x: FLOW.x + 8, y: FLOW.y + 8 };

/** The top of each stacked child. */
const stackTops = async (canvas: CanvasDriver): Promise<number[]> => [
	(await boxOf(canvas, "text-1")).y,
	(await boxOf(canvas, "figure-1")).y,
	(await boxOf(canvas, "text-2")).y,
];

/**
 * Whether each child starts at the inner left edge, one gap below the one above, the
 * first at the padding, and what the figure holds lies where the document put it
 * against the figure.
 */
const expectStacked = async (canvas: CanvasDriver): Promise<void> => {
	const flow = await boxOf(canvas, "flow-1");
	const text = await boxOf(canvas, "text-1");
	const figure = await boxOf(canvas, "figure-1");
	const last = await boxOf(canvas, "text-2");
	const held = await boxOf(canvas, "rect-1");
	for (const child of [text, figure, last]) {
		expectNear(child.x, flow.x + FLOW.padding);
	}
	expectNear(text.y, flow.y + FLOW.padding);
	expectNear(figure.y, text.y + text.height + FLOW.gap);
	expectNear(last.y, figure.y + figure.height + FLOW.gap);
	expectNear(flow.y + flow.height, last.y + last.height + FLOW.padding);
	expectNear(held.x - figure.x, 20);
	expectNear(held.y - figure.y, 10);
};

/** A point on the figure's empty area, below the rect it holds. */
const figureEmptyPoint = async (canvas: CanvasDriver) => {
	const figure = await boxOf(canvas, "figure-1");
	return { x: figure.x + 30, y: figure.y + figure.height - 15 };
};

test.describe("flow", () => {
	test("opens a document whose children all sit at 0 stacked from the top", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await expect(canvas.objectById("flow-1")).toBeVisible();
		await expectStacked(canvas);
		expectNear(
			(await boxOf(canvas, "figure-1")).width,
			FLOW.width - 2 * FLOW.padding,
		);
		expectNear(
			(await boxOf(canvas, "rect-3")).x - (await boxOf(canvas, "rect-2")).x,
			100,
		);
	});

	test("draws a dashed placeholder inside the padding while it stacks nothing", async ({
		canvas,
	}) => {
		await canvas.page.evaluate(
			(text) => {
				(window as unknown as HarnessWindow).__setHarnessDoc?.(text);
			},
			JSON.stringify({
				version: 1,
				root: [{ id: "flow-1", type: "flow", ...FLOW, children: [] }],
			}),
		);
		await expect(canvas.objectById("flow-1")).toBeVisible();

		// Drawn right after the flow's box, which carries the id.
		const placeholder = canvas
			.objectById("flow-1")
			.locator("xpath=following-sibling::*[1]");
		await expect(placeholder).toBeVisible();
		expect(
			await placeholder.evaluate(
				(element) => getComputedStyle(element).strokeDasharray,
			),
		).not.toBe("none");
		const flow = await boxOf(canvas, "flow-1");
		const placeholderBox = await placeholder.boundingBox();
		if (!placeholderBox) {
			throw new Error("cannot read the box of the placeholder");
		}
		const placeholderTopLeft = canvas.toContent(placeholderBox);
		expectNear(placeholderTopLeft.x, flow.x + FLOW.padding);
		expectNear(placeholderTopLeft.y, flow.y + FLOW.padding);
		expectNear(placeholderBox.width, flow.width - 2 * FLOW.padding);
	});

	test("draws a stated border, none where none is stated, and none under the pointer", async ({
		canvas,
	}) => {
		const borderedFlow = { ...FLOW, x: 600 };
		await canvas.page.evaluate(
			(text) => {
				(window as unknown as HarnessWindow).__setHarnessDoc?.(text);
			},
			JSON.stringify({
				version: 1,
				root: [
					{ id: "flow-1", type: "flow", ...FLOW, children: [] },
					{
						id: "flow-2",
						type: "flow",
						...borderedFlow,
						stroke: "#999999",
						strokeWidth: 2,
						strokeDashType: "dashed",
						strokeOpacity: 0.5,
						children: [],
					},
				],
			}),
		);
		await expect(canvas.objectById("flow-2")).toBeVisible();
		const strokeOf = (id: string) =>
			canvas.objectById(id).evaluate((element) => {
				const style = getComputedStyle(element);
				return {
					color: style.stroke,
					width: style.strokeWidth,
					dasharray: style.strokeDasharray,
					opacity: style.strokeOpacity,
				};
			});

		expect((await strokeOf("flow-1")).color).toBe("rgba(0, 0, 0, 0)");
		const bordered = await strokeOf("flow-2");
		expect(bordered).toMatchObject({
			color: "rgb(153, 153, 153)",
			width: "2px",
			opacity: "0.5",
		});
		expect(bordered.dasharray).not.toBe("none");

		const plainPaddingPoint = canvas.toScreen(flowPaddingPoint);
		await canvas.page.mouse.move(plainPaddingPoint.x, plainPaddingPoint.y);
		const borderedPaddingPoint = canvas.toScreen({
			x: borderedFlow.x + 8,
			y: borderedFlow.y + 8,
		});
		expect((await strokeOf("flow-1")).color).toBe("rgba(0, 0, 0, 0)");
		await canvas.page.mouse.move(
			borderedPaddingPoint.x,
			borderedPaddingPoint.y,
		);
		expect((await strokeOf("flow-2")).color).toBe("rgb(153, 153, 153)");
	});

	test("takes a border from the sidebar's Border color", async ({ canvas }) => {
		await loadFlowDoc(canvas);
		await canvas.openPropertyPanel();
		await canvas.clickAt(flowPaddingPoint);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);

		await canvas.page
			.locator(`${selectors.propertyPanel} [aria-label="Stroke Color"]`)
			.click();
		await canvas.page.click(selectors.propertyPanelSet("stroke", "#dc2626"));

		const expected = await canvas.normalizeColor("#dc2626");
		await expect
			.poll(() => canvas.computedColor("flow-1", "stroke"))
			.toBe(expected);
	});

	test("pushes what follows a paragraph down while it is typed, to where the commit leaves it", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const figureBefore = await boxOf(canvas, "figure-1");

		await canvas.typeTextAt(
			centerOf(await boxOf(canvas, "text-1")),
			` and then ${LONG_TEXT} ${LONG_TEXT}`,
		);

		// Still open: the draft alone pushes the rest of the flow down.
		await expect
			.poll(async () => (await boxOf(canvas, "figure-1")).y)
			.toBeGreaterThan(figureBefore.y + 20);
		const whileTyping = await stackTops(canvas);
		const flowWhileTyping = await boxOf(canvas, "flow-1");

		await canvas.commitText();
		await expect.poll(() => stackTops(canvas)).toEqual(whileTyping);
		expectNear((await boxOf(canvas, "flow-1")).height, flowWhileTyping.height);
		await expectStacked(canvas);
	});

	test("re-wraps a paragraph and narrows a figure as it is narrowed", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas, LONG_TEXT);
		const textBefore = await boxOf(canvas, "text-1");

		await canvas.selectAt(flowPaddingPoint);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);
		await canvas.dragTransformHandle("rightCenter", {
			x: FLOW.x + 220,
			y: FLOW.y + 40,
		});

		const flowAfter = await boxOf(canvas, "flow-1");
		expectNear(flowAfter.width, 220);
		const textAfter = await boxOf(canvas, "text-1");
		expect(textAfter.width).toBeLessThanOrEqual(220 - 2 * FLOW.padding + 2);
		expect(textAfter.height).toBeGreaterThan(textBefore.height);
		expectNear((await boxOf(canvas, "figure-1")).width, 220 - 2 * FLOW.padding);
		await expectStacked(canvas);
	});

	test("carries its children along when it is dragged", async ({ canvas }) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "text-2");
		const innerBefore = await boxOf(canvas, "rect-3");

		await canvas.drag(flowPaddingPoint, {
			x: flowPaddingPoint.x + 120,
			y: flowPaddingPoint.y + 60,
		});

		const rectAfter = await boxOf(canvas, "text-2");
		const innerAfter = await boxOf(canvas, "rect-3");
		expectNear(rectAfter.x - rectBefore.x, 120);
		expectNear(rectAfter.y - rectBefore.y, 60);
		expectNear(innerAfter.x - innerBefore.x, 120);
		expectNear(innerAfter.y - innerBefore.y, 60);
	});

	test("closes the stack up when a child is deleted, and undo takes it back", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const figureBefore = await boxOf(canvas, "figure-1");
		const lastBefore = await boxOf(canvas, "text-2");

		await drillAt(canvas, await figureEmptyPoint(canvas), [
			"flow-1",
			"figure-1",
		]);
		await canvas.deleteSelection();

		await expect
			.poll(async () => (await boxOf(canvas, "text-2")).y)
			.toBeLessThan(lastBefore.y - 30);
		expectNear((await boxOf(canvas, "text-2")).y, figureBefore.y);

		await canvas.undo();
		await expect
			.poll(async () => (await boxOf(canvas, "text-2")).y - lastBefore.y)
			.toBe(0);
		await expectStacked(canvas);
	});

	test("picks the flow first, then a child on the next press", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);

		await drillAt(canvas, await figureEmptyPoint(canvas), [
			"flow-1",
			"figure-1",
		]);
	});

	test("drills through the flow, its figure and a group in it to a shape", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);

		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-2")), [
			"flow-1",
			"figure-1",
			"group-1",
			"rect-2",
		]);

		await canvas.deselect();
		await canvas.clickAt(flowPaddingPoint);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);
	});

	test("picks the flow with a marquee over all of its children", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const flow = await boxOf(canvas, "flow-1");

		// From outside the flow to inside its bottom-right padding: every child is
		// enclosed, the flow's own box is not.
		await canvas.drag(
			{ x: flow.x - 20, y: flow.y - 20 },
			{ x: flow.x + flow.width - 8, y: flow.y + flow.height - 8 },
			12,
		);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);
	});

	test("leaves its paragraph and its figure where they are when dragged", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const textBefore = await boxOf(canvas, "text-1");
		const textCenter = centerOf(textBefore);
		await drillAt(canvas, textCenter, ["flow-1", "text-1"]);
		await canvas.drag(textCenter, {
			x: textCenter.x + 60,
			y: textCenter.y + 80,
		});
		expect(await boxOf(canvas, "text-1")).toEqual(textBefore);
		expect(await selectedIds(canvas.page)).toEqual(["text-1"]);

		await canvas.deselect();
		const figureBefore = await boxOf(canvas, "figure-1");
		const heldBefore = await boxOf(canvas, "rect-1");
		const from = await figureEmptyPoint(canvas);
		await drillAt(canvas, from, ["flow-1", "figure-1"]);
		await canvas.drag(from, { x: from.x + 60, y: from.y + 80 });
		expect(await boxOf(canvas, "figure-1")).toEqual(figureBefore);
		expect(await boxOf(canvas, "rect-1")).toEqual(heldBefore);
	});

	test("offers the handles the flow leaves free", async ({ canvas }) => {
		await loadFlowDoc(canvas);
		const transformHandles = async () =>
			(await canvas.visibleControlIds())
				.filter((descriptor) => descriptor.startsWith("transform/"))
				.sort();

		await canvas.clickAt(flowPaddingPoint);
		await expect
			.poll(transformHandles)
			.toEqual(["transform/resize:leftCenter", "transform/resize:rightCenter"]);

		await canvas.deselect();
		await drillAt(canvas, centerOf(await boxOf(canvas, "text-1")), [
			"flow-1",
			"text-1",
		]);
		await expect.poll(transformHandles).toEqual([]);

		await canvas.deselect();
		await drillAt(canvas, await figureEmptyPoint(canvas), [
			"flow-1",
			"figure-1",
		]);
		await expect
			.poll(transformHandles)
			.toEqual(["transform/resize:bottomCenter"]);
	});

	test("lets the sidebar type only what the flow leaves free", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await canvas.openPropertyPanel();
		const field = (name: string) =>
			canvas.page.getByTestId(`property-field:${name}`);

		await drillAt(canvas, centerOf(await boxOf(canvas, "text-1")), [
			"flow-1",
			"text-1",
		]);
		await expect(field("x")).toHaveAttribute("readonly", "");
		await expect(field("y")).toHaveAttribute("readonly", "");

		await canvas.deselect();
		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-1")), [
			"flow-1",
			"figure-1",
			"rect-1",
		]);
		await expect(field("x")).not.toHaveAttribute("readonly", "");
		await expect(field("y")).not.toHaveAttribute("readonly", "");
	});
});
