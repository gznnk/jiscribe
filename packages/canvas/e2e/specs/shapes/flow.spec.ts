import type { Page } from "@playwright/test";

import { expect, test } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * The flow column: a container stacking its children top to bottom, the height and the
 * children's places derived from what they hold. Guarded behavior:
 *
 * - typing into a paragraph pushes what follows it down while the editor is still open
 * - narrowing the column re-wraps its paragraphs and pushes what follows them down
 * - dragging the column carries its children along
 * - a group the column shifts keeps the connector between its own shapes in shape
 * - a click inside a group the column stacks picks the group, not the column
 * - undo takes the restack back with the edit that caused it
 * - the column offers its side handles alone, a stacked paragraph no resize handle,
 *   and a stacked group no rotation knob, nor a selection holding one
 * - the sidebar shows the values the column derives without letting them be typed
 * - the context menu over a stacked child offers to take it out, and doing so does
 * - dragging a shape inside a stacked group restacks what follows while the pointer is
 *   down, the group held where it began until the release
 */

type HarnessWindow = {
	__setHarnessDoc?: (docText: string) => void;
	__canvasHandle?: { selection: { getSelectedIds: () => string[] } } | null;
};

type Box = { x: number; y: number; width: number; height: number };

const FLOW = { x: 100, y: 80, width: 400, padding: 20, gap: 16 };

const LONG_TEXT =
	"A paragraph long enough to wrap onto several lines once the column it sits in is narrowed by its edge";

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
					{
						id: "text-1",
						type: "text",
						x: 0,
						y: 0,
						text: firstText,
						fontSize: 16,
					},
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
						id: "text-2",
						type: "text",
						x: 0,
						y: 0,
						text: "After",
						fontSize: 16,
					},
				],
			},
			{
				id: "connector-1",
				type: "connector",
				source: {
					owner: { id: "rect-2" },
					anchor: { kind: "edge", side: "right", t: 0.5 },
				},
				target: {
					owner: { id: "rect-3" },
					anchor: { kind: "edge", side: "left", t: 0.5 },
				},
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
	await expect(canvas.objectById("rect-3")).toHaveCount(1);
};

/** The drawn box of the element carrying `id`, in content coordinates. */
const boxOf = async (canvas: CanvasDriver, id: string): Promise<Box> => {
	const box = await canvas.objectById(id).first().boundingBox();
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

/**
 * Within 2px: drawn boxes are read off the DOM, which rounds, and a handle dragged to a
 * point may snap a pixel off it.
 */
const expectNear = (actual: number, expected: number): void => {
	expect(
		Math.abs(actual - expected),
		`${actual} against ${expected}`,
	).toBeLessThanOrEqual(2);
};

/** A point on the column's padding, left of everything it stacks. */
const flowPaddingPoint = { x: FLOW.x + 8, y: FLOW.y + 8 };

test.describe("flow", () => {
	test("pushes what follows a paragraph down while it is being typed", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");

		await canvas.typeTextAt(
			centerOf(await boxOf(canvas, "text-1")),
			` and then ${LONG_TEXT} ${LONG_TEXT}`,
		);

		// Still open: the draft alone pushes the rest of the column down.
		await expect
			.poll(async () => (await boxOf(canvas, "rect-1")).y)
			.toBeGreaterThan(rectBefore.y + 20);
		await canvas.commitText();
		const textBox = await boxOf(canvas, "text-1");
		const rectAfter = await boxOf(canvas, "rect-1");
		expectNear(rectAfter.y, textBox.y + textBox.height + FLOW.gap);
	});

	test("re-wraps a paragraph and pushes what follows it down as the column is narrowed", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas, LONG_TEXT);
		const textBefore = await boxOf(canvas, "text-1");
		const rectBefore = await boxOf(canvas, "rect-1");

		await canvas.selectAt(flowPaddingPoint);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);
		await canvas.dragTransformHandle("rightCenter", {
			x: FLOW.x + 220,
			y: FLOW.y + 40,
		});

		const flowAfter = await boxOf(canvas, "flow-1");
		const textAfter = await boxOf(canvas, "text-1");
		const rectAfter = await boxOf(canvas, "rect-1");
		expectNear(flowAfter.width, 220);
		// The drawn lines, which stay inside the room the padding leaves.
		expect(textAfter.width).toBeLessThanOrEqual(220 - 2 * FLOW.padding + 2);
		expect(textAfter.height).toBeGreaterThan(textBefore.height);
		expect(rectAfter.y - rectBefore.y).toBeGreaterThan(
			(textAfter.height - textBefore.height) / 2,
		);
	});

	test("carries its children along when it is dragged", async ({ canvas }) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const innerBefore = await boxOf(canvas, "rect-3");

		await canvas.drag(flowPaddingPoint, {
			x: flowPaddingPoint.x + 120,
			y: flowPaddingPoint.y + 60,
		});

		const rectAfter = await boxOf(canvas, "rect-1");
		const innerAfter = await boxOf(canvas, "rect-3");
		expectNear(rectAfter.x - rectBefore.x, 120);
		expectNear(rectAfter.y - rectBefore.y, 60);
		expectNear(innerAfter.x - innerBefore.x, 120);
		expectNear(innerAfter.y - innerBefore.y, 60);
	});

	test("keeps the connector between a stacked group's shapes in shape when the group is shifted", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const pointsBefore = await canvas.connectorPoints("connector-1");
		const groupShapeBefore = await boxOf(canvas, "rect-2");

		await canvas.typeTextAt(
			centerOf(await boxOf(canvas, "text-1")),
			` ${LONG_TEXT} ${LONG_TEXT}`,
		);
		await canvas.commitText();

		const groupShapeAfter = await boxOf(canvas, "rect-2");
		const shift = {
			x: groupShapeAfter.x - groupShapeBefore.x,
			y: groupShapeAfter.y - groupShapeBefore.y,
		};
		expect(shift.y).toBeGreaterThan(20);
		const pointsAfter = await canvas.connectorPoints("connector-1");
		expect(pointsAfter).toHaveLength(pointsBefore.length);
		pointsAfter.forEach((point, index) => {
			expectNear(point.x - pointsBefore[index].x, shift.x);
			expectNear(point.y - pointsBefore[index].y, shift.y);
		});
	});

	test("picks a group it stacks, not itself, for a click on the group's shape", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);

		await canvas.clickAt(centerOf(await boxOf(canvas, "rect-2")));
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["group-1"]);

		await canvas.deselect();
		await canvas.clickAt(centerOf(await boxOf(canvas, "rect-1")));
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["rect-1"]);

		await canvas.deselect();
		await canvas.clickAt(flowPaddingPoint);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);
	});

	test("takes the restack back with the edit on undo", async ({ canvas }) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const flowBefore = await boxOf(canvas, "flow-1");

		await canvas.typeTextAt(
			centerOf(await boxOf(canvas, "text-1")),
			` ${LONG_TEXT} ${LONG_TEXT}`,
		);
		await canvas.commitText();
		await expect
			.poll(async () => (await boxOf(canvas, "rect-1")).y)
			.toBeGreaterThan(rectBefore.y + 20);

		await canvas.undo();

		await expect
			.poll(async () =>
				Math.abs((await boxOf(canvas, "rect-1")).y - rectBefore.y),
			)
			.toBeLessThanOrEqual(2);
		expectNear((await boxOf(canvas, "flow-1")).height, flowBefore.height);
	});

	test("offers the handles the column leaves to the author", async ({
		canvas,
	}) => {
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
		await canvas.clickAt(centerOf(await boxOf(canvas, "text-1")));
		await expect.poll(transformHandles).toEqual(["transform/rotation"]);

		await canvas.deselect();
		await canvas.clickAt(centerOf(await boxOf(canvas, "rect-2")));
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["group-1"]);
		await expect.poll(transformHandles).not.toContain("transform/rotation");
		expect(await transformHandles()).toContain("transform/resize:bottomRight");
	});

	test("withholds the rotation knob from a selection holding a stacked group", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);

		await canvas.clickAt(centerOf(await boxOf(canvas, "rect-1")));
		await canvas.shiftClickAt(centerOf(await boxOf(canvas, "rect-2")));
		await expect
			.poll(async () => (await selectedIds(canvas.page)).sort())
			.toEqual(["group-1", "rect-1"]);

		const controls = await canvas.visibleControlIds();
		expect(controls).toContain("transform/resize:bottomRight");
		expect(controls).not.toContain("transform/rotation");
	});

	test("shows the values the column derives in the sidebar without letting them be typed", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await canvas.openPropertyPanel();
		const field = (name: string) =>
			canvas.page.getByTestId(`property-field:${name}`);

		await canvas.clickAt(centerOf(await boxOf(canvas, "text-1")));
		await expect(field("x")).toBeDisabled();
		await expect(field("y")).toBeDisabled();

		await canvas.deselect();
		await canvas.clickAt(centerOf(await boxOf(canvas, "rect-1")));
		await expect(field("x")).toBeDisabled();
		await expect(field("width")).toBeEnabled();

		await canvas.deselect();
		await canvas.clickAt(flowPaddingPoint);
		await expect.poll(() => selectedIds(canvas.page)).toEqual(["flow-1"]);
		await expect(field("x")).toBeEnabled();
		await expect(field("width")).toBeEnabled();
		await expect(field("height")).toBeDisabled();
	});

	test("takes a stacked child out of the column from the context menu", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectPoint = centerOf(await boxOf(canvas, "rect-1"));
		const removeItem = canvas.page.locator(
			'[data-id="context-menu"][data-action="command:removeFromFlow"]',
		);

		// Over the column itself there is nothing to take out, so the item is not offered.
		await canvas.openContextMenu(flowPaddingPoint);
		await expect(removeItem).toHaveCount(0);
		// With every flow item gone, the separators around them do not stand together.
		const separatorRuns = await canvas.page.evaluate((itemSelector) => {
			const menu = document.querySelector(itemSelector)?.parentElement;
			const kinds = [...(menu?.children ?? [])].map((child) =>
				child.getAttribute("role") === "separator" ? "separator" : "item",
			);
			return {
				adjacent: kinds.some(
					(kind, index) =>
						kind === "separator" && kinds[index + 1] === "separator",
				),
				trailing: kinds.at(-1) === "separator",
				separators: kinds.filter((kind) => kind === "separator").length,
			};
		}, selectors.contextMenuAny);
		expect(separatorRuns.separators).toBeGreaterThan(0);
		expect(separatorRuns.adjacent).toBe(false);
		expect(separatorRuns.trailing).toBe(false);
		await canvas.deselect();
		await expect.poll(() => canvas.contextMenuVisible()).toBe(false);

		await canvas.openContextMenu(rectPoint);
		await canvas.clickContextMenuCommand("removeFromFlow");

		// Beside the column, 40px right of its right edge.
		await expect
			.poll(async () =>
				Math.abs(
					(await boxOf(canvas, "rect-1")).x - (FLOW.x + FLOW.width + 40),
				),
			)
			.toBeLessThanOrEqual(2);
		// The group below it rose into its place.
		expect((await boxOf(canvas, "rect-2")).y).toBeLessThan(rectPoint.y);
	});

	/**
	 * Selects a shape inside the stacked group through the canvas handle: two clicks
	 * would read as a double click and open the shape's text instead.
	 */
	const pickGroupedShape = async (canvas: CanvasDriver, id: string) => {
		await canvas.page.evaluate((targetId) => {
			(
				window as unknown as {
					__canvasHandle?: { selection: { select: (ids: string[]) => void } };
				}
			).__canvasHandle?.selection.select([targetId]);
		}, id);
		await expect.poll(() => selectedIds(canvas.page)).toEqual([id]);
		return centerOf(await boxOf(canvas, id));
	};

	test("restacks what follows a stacked group while a shape in it is dragged down", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const afterBefore = await boxOf(canvas, "text-2");
		const from = await pickGroupedShape(canvas, "rect-3");

		let afterDuringDrag = afterBefore;
		await canvas.dragInspecting(
			from,
			{ x: from.x, y: from.y + 60 },
			async () => {
				await expect
					.poll(async () => (await boxOf(canvas, "text-2")).y)
					.toBeGreaterThan(afterBefore.y + 40);
				afterDuringDrag = await boxOf(canvas, "text-2");
			},
		);

		expectNear((await boxOf(canvas, "text-2")).y, afterDuringDrag.y);
	});

	test("restacks what follows a stacked group and grows the column while a shape in it is resized taller", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const afterBefore = await boxOf(canvas, "text-2");
		const flowBefore = await boxOf(canvas, "flow-1");
		await pickGroupedShape(canvas, "rect-3");
		const shape = await boxOf(canvas, "rect-3");

		await canvas.dragTransformHandle(
			"bottomCenter",
			{ x: shape.x + shape.width / 2, y: shape.y + shape.height + 60 },
			{
				inspect: async () => {
					await expect
						.poll(async () => (await boxOf(canvas, "text-2")).y)
						.toBeGreaterThan(afterBefore.y + 40);
					expect((await boxOf(canvas, "flow-1")).height).toBeGreaterThan(
						flowBefore.height + 40,
					);
				},
			},
		);
	});

	test("holds a stacked group and what is around it while a shape is dragged above it, restacking on the release", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const beforeBox = await boxOf(canvas, "rect-1");
		const afterBefore = await boxOf(canvas, "text-2");
		const shapeBefore = await boxOf(canvas, "rect-2");
		const from = await pickGroupedShape(canvas, "rect-2");
		const to = { x: from.x, y: from.y - 100 };

		await canvas.dragInspecting(from, to, async () => {
			// The shape is under the cursor; nothing around it has moved.
			await expect
				.poll(async () => centerOf(await boxOf(canvas, "rect-2")).y)
				.toBeLessThan(from.y - 90);
			expectNear(centerOf(await boxOf(canvas, "rect-2")).y, to.y);
			expectNear((await boxOf(canvas, "rect-1")).y, beforeBox.y);
			expectNear((await boxOf(canvas, "text-2")).y, afterBefore.y);
		});

		// Released, the group is put back in its place in the stack, now 100 taller.
		await expect
			.poll(async () => (await boxOf(canvas, "text-2")).y)
			.toBeGreaterThan(afterBefore.y + 90);
		expectNear((await boxOf(canvas, "rect-2")).y, shapeBefore.y);
	});
});
