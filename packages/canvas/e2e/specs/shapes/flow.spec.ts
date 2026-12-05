import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * The flow: a column stacking its children top to bottom, its height and the
 * children's places worked out from what they hold. Guarded behavior:
 *
 * - it is drawn, and a document whose children all sit at 0 opens stacked
 * - one stacking nothing draws a dashed placeholder inside its padding
 * - it draws the border it states, none when it states none, and none of its
 *   own under the pointer; the sidebar's Border color gives it one
 * - typing into a paragraph pushes what follows it down while the editor is
 *   open, to where the commit leaves it
 * - narrowing it re-wraps a paragraph and brings a child that no longer fits inside
 * - dragging it carries its children along, keeping how far across each one sits
 * - deleting a child closes the stack up, and undo takes it back
 * - a press on a child picks the flow first and each next press one level
 *   further down, as in a group; a press on the padding picks the flow
 * - a marquee over all of its children picks the flow
 * - a child dragged moves across only; a paragraph does not move
 * - the handles, and the sidebar's fields for a child, offer only what the flow leaves free
 * - a paste with a child selected, and a duplicate of a child, go right after it,
 *   keeping how far across the original sits; a paste with the flow selected goes
 *   to the root, shifted as anywhere else
 */

type HarnessWindow = {
	__setHarnessDoc?: (docText: string) => void;
	__canvasHandle?: { selection: { getSelectedIds: () => string[] } } | null;
};

type Box = { x: number; y: number; width: number; height: number };

const FLOW = { x: 100, y: 80, width: 400, padding: 20, gap: 16 };

const LONG_TEXT =
	"A paragraph long enough to wrap onto several lines once the column it sits in is narrowed by its edge";

/** The flow's children, every one of them at 0: the layout puts them in place. */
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
					{ id: "rect-1", type: "rect", x: 0, y: 0, width: 100, height: 40 },
					{
						id: "group-1",
						type: "group",
						children: [
							{ id: "rect-2", type: "rect", x: 0, y: 0, width: 60, height: 40 },
							{
								id: "rect-3",
								type: "rect",
								x: 200,
								y: 60,
								width: 60,
								height: 40,
							},
						],
					},
					{
						id: "rect-4",
						type: "rect",
						x: 300,
						y: 0,
						width: 60,
						height: 40,
					},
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
	await expect(canvas.objectById("rect-4")).toHaveCount(1);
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

/** The top of each stacked child, the figure read by its top shape. */
const stackTops = async (canvas: CanvasDriver): Promise<number[]> => [
	(await boxOf(canvas, "text-1")).y,
	(await boxOf(canvas, "rect-1")).y,
	(await boxOf(canvas, "rect-2")).y,
	(await boxOf(canvas, "rect-4")).y,
];

/** Whether each child starts one gap below the one above, the first at the padding. */
const expectStacked = async (canvas: CanvasDriver): Promise<void> => {
	const flow = await boxOf(canvas, "flow-1");
	const text = await boxOf(canvas, "text-1");
	const rect = await boxOf(canvas, "rect-1");
	const figureBottom = Math.max(
		(await boxOf(canvas, "rect-2")).y + 40,
		(await boxOf(canvas, "rect-3")).y + 40,
	);
	const last = await boxOf(canvas, "rect-4");
	expectNear(text.y, flow.y + FLOW.padding);
	expectNear(rect.y, text.y + text.height + FLOW.gap);
	expectNear(
		(await boxOf(canvas, "rect-2")).y,
		rect.y + rect.height + FLOW.gap,
	);
	expectNear(last.y, figureBottom + FLOW.gap);
	expectNear(flow.y + flow.height, last.y + last.height + FLOW.padding);
};

test.describe("flow", () => {
	test("opens a document whose children all sit at 0 stacked from the top", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await expect(canvas.objectById("flow-1")).toBeVisible();
		await expectStacked(canvas);
		// What the document gives across is kept.
		expectNear((await boxOf(canvas, "rect-1")).x, FLOW.x + FLOW.padding);
		expectNear((await boxOf(canvas, "rect-4")).x, 300);
		expectNear(
			(await boxOf(canvas, "rect-3")).x - (await boxOf(canvas, "rect-2")).x,
			200,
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
		const rectBefore = await boxOf(canvas, "rect-1");

		await canvas.typeTextAt(
			centerOf(await boxOf(canvas, "text-1")),
			` and then ${LONG_TEXT} ${LONG_TEXT}`,
		);

		// Still open: the draft alone pushes the rest of the flow down.
		await expect
			.poll(async () => (await boxOf(canvas, "rect-1")).y)
			.toBeGreaterThan(rectBefore.y + 20);
		const whileTyping = await stackTops(canvas);
		const flowWhileTyping = await boxOf(canvas, "flow-1");

		await canvas.commitText();
		await expect.poll(() => stackTops(canvas)).toEqual(whileTyping);
		expectNear((await boxOf(canvas, "flow-1")).height, flowWhileTyping.height);
		await expectStacked(canvas);
	});

	test("re-wraps a paragraph and brings a child inside as it is narrowed", async ({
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
		// rect-4 sat at x 300, past the new right edge: it comes inside.
		const last = await boxOf(canvas, "rect-4");
		expectNear(last.x + last.width, FLOW.x + 220 - FLOW.padding);
		await expectStacked(canvas);
	});

	test("carries its children along when it is dragged", async ({ canvas }) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-4");
		const innerBefore = await boxOf(canvas, "rect-3");

		await canvas.drag(flowPaddingPoint, {
			x: flowPaddingPoint.x + 120,
			y: flowPaddingPoint.y + 60,
		});

		const rectAfter = await boxOf(canvas, "rect-4");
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
		const rectBefore = await boxOf(canvas, "rect-1");
		const figureBefore = await boxOf(canvas, "rect-2");

		await drillAt(canvas, centerOf(rectBefore), ["flow-1", "rect-1"]);
		await canvas.deleteSelection();

		await expect
			.poll(async () => (await boxOf(canvas, "rect-2")).y)
			.toBeLessThan(figureBefore.y - 30);
		expectNear((await boxOf(canvas, "rect-2")).y, rectBefore.y);

		await canvas.undo();
		await expect
			.poll(async () => (await boxOf(canvas, "rect-2")).y - figureBefore.y)
			.toBe(0);
		await expectStacked(canvas);
	});

	test("picks the flow first, then a child on the next press", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);

		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-1")), [
			"flow-1",
			"rect-1",
		]);
	});

	test("drills through the flow and a figure in it to the figure's shape", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);

		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-2")), [
			"flow-1",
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

	test("moves a dragged child across only, and leaves a paragraph where it is", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const from = centerOf(rectBefore);
		await drillAt(canvas, from, ["flow-1", "rect-1"]);

		await canvas.drag(from, { x: from.x + 100, y: from.y + 150 });

		await expect
			.poll(async () => (await boxOf(canvas, "rect-1")).x - rectBefore.x)
			.toBeGreaterThan(98);
		expectNear((await boxOf(canvas, "rect-1")).y, rectBefore.y);

		const textBefore = await boxOf(canvas, "text-1");
		const textCenter = centerOf(textBefore);
		await canvas.deselect();
		await drillAt(canvas, textCenter, ["flow-1", "text-1"]);
		await canvas.drag(textCenter, {
			x: textCenter.x + 60,
			y: textCenter.y + 80,
		});
		const textAfter = await boxOf(canvas, "text-1");
		expectNear(textAfter.x, textBefore.x);
		expectNear(textAfter.y, textBefore.y);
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
		await drillAt(canvas, centerOf(await boxOf(canvas, "rect-1")), [
			"flow-1",
			"rect-1",
		]);
		await expect
			.poll(transformHandles)
			.toContain("transform/resize:bottomRight");
	});

	test("stacks a paste right after the selected child, keeping its x", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const figureBefore = await boxOf(canvas, "rect-2");
		await canvas.clickAt(centerOf(rectBefore));
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["rect-1"]);

		await canvas.copy();
		await canvas.paste();

		await expect.poll(() => selectedIds(canvas.page)).not.toEqual(["rect-1"]);
		const [copyId] = await selectedIds(canvas.page);
		const copy = await boxOf(canvas, copyId);
		expectNear(copy.x, rectBefore.x);
		expectNear(copy.y, rectBefore.y + rectBefore.height + FLOW.gap);
		expectNear(
			(await boxOf(canvas, "rect-2")).y,
			figureBefore.y + rectBefore.height + FLOW.gap,
		);
	});

	test("pastes at the root, shifted, with the flow itself selected", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const flowBefore = await boxOf(canvas, "flow-1");
		await canvas.clickAt(centerOf(rectBefore));
		await canvas.copy();
		await canvas.clickAt(flowPaddingPoint);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);

		await canvas.paste();

		await expect.poll(() => selectedIds(canvas.page)).not.toEqual(["flow-1"]);
		const [copyId] = await selectedIds(canvas.page);
		const copy = await boxOf(canvas, copyId);
		expectNear(copy.x, rectBefore.x + 20);
		expectNear(copy.y, rectBefore.y + 20);
		expectNear((await boxOf(canvas, "flow-1")).height, flowBefore.height);
		await expectStacked(canvas);
	});

	test("stacks a duplicate right after the child, not shifted across", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-4");
		await canvas.clickAt(centerOf(rectBefore));
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["rect-4"]);

		await canvas.duplicate();

		await expect.poll(() => selectedIds(canvas.page)).not.toEqual(["rect-4"]);
		const [copyId] = await selectedIds(canvas.page);
		const copy = await boxOf(canvas, copyId);
		expectNear(copy.x, rectBefore.x);
		expectNear(copy.y, rectBefore.y + rectBefore.height + FLOW.gap);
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
			"rect-1",
		]);
		await expect(field("x")).not.toHaveAttribute("readonly", "");
		await expect(field("y")).toHaveAttribute("readonly", "");
	});
});
