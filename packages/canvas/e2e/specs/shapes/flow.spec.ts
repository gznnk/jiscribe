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
 * - dragging puts a shape into the column, reorders it there or takes it out, a line
 *   showing where it goes before the release; Alt places it freely over the column
 * - dragging a shape inside a stacked group restacks what follows while the pointer is
 *   down, the group held where it began until the release
 * - a shape dragged off the shape library is stacked where the line shows, a text
 *   taking the column's inner width; Alt places it freely; one undo takes it back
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
			{
				id: "rect-root",
				type: "rect",
				x: 857,
				y: 733,
				width: 80,
				height: 40,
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

	test("drags a shape at the root into the column, showing where it goes before the release", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const afterBefore = await boxOf(canvas, "text-2");
		const from = centerOf(await boxOf(canvas, "rect-root"));
		await canvas.clickAt(from);

		await canvas.dragInspecting(
			from,
			{ x: rectBefore.x + 50, y: rectBefore.y + 5 },
			async () => {
				await expect(
					canvas.page.locator(selectors.flowDropLine),
				).toHaveAttribute("data-index", "1");
				await expect(
					canvas.page.locator(selectors.flowDropTarget),
				).toHaveAttribute("data-flow-id", "flow-1");
				// Nothing in the column moves until the release.
				expectNear((await boxOf(canvas, "rect-1")).y, rectBefore.y);
				expectNear((await boxOf(canvas, "text-2")).y, afterBefore.y);
			},
		);

		await expect(canvas.page.locator(selectors.flowDropLine)).toHaveCount(0);
		await expect
			.poll(async () => (await boxOf(canvas, "rect-1")).y)
			.toBeGreaterThan(rectBefore.y + 30);
		const dropped = await boxOf(canvas, "rect-root");
		expectNear(dropped.x, FLOW.x + FLOW.padding);
		expect(dropped.y).toBeLessThan((await boxOf(canvas, "rect-1")).y);
	});

	test("reorders a stacked child by dragging it within the column", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const afterBefore = await boxOf(canvas, "text-2");
		const from = centerOf(await boxOf(canvas, "rect-1"));
		await canvas.clickAt(from);

		await canvas.drag(from, {
			x: from.x,
			y: afterBefore.y + afterBefore.height + 4,
		});

		// Both boxes are read on each poll: the paragraph moves up as the drop restacks.
		await expect
			.poll(
				async () =>
					(await boxOf(canvas, "rect-1")).y - (await boxOf(canvas, "text-2")).y,
			)
			.toBeGreaterThan(0);
	});

	test("takes a stacked child out of the column by dragging it outside", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const groupBefore = await boxOf(canvas, "rect-2");
		const from = centerOf(await boxOf(canvas, "rect-1"));
		await canvas.clickAt(from);

		await canvas.drag(from, { x: 700, y: 640 });

		await expect
			.poll(async () => (await boxOf(canvas, "rect-2")).y)
			.toBeLessThan(groupBefore.y - 30);
		expectNear(centerOf(await boxOf(canvas, "rect-1")).x, 700);
		expectNear(centerOf(await boxOf(canvas, "rect-1")).y, 640);
	});

	test("places a shape over the column without stacking it while Alt is held", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const from = centerOf(await boxOf(canvas, "rect-root"));
		await canvas.clickAt(from);
		const to = { x: rectBefore.x + 200, y: rectBefore.y + 20 };

		await canvas.dragInspecting(
			from,
			to,
			async () => {
				await expect(canvas.page.locator(selectors.flowDropLine)).toHaveCount(
					0,
				);
			},
			{ alt: true },
		);

		expectNear(centerOf(await boxOf(canvas, "rect-root")).x, to.x);
		expectNear(centerOf(await boxOf(canvas, "rect-root")).y, to.y);
		expectNear((await boxOf(canvas, "rect-1")).y, rectBefore.y);
	});

	test("takes a drop into the column back with one undo", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		const rectBefore = await boxOf(canvas, "rect-1");
		const rootBefore = await boxOf(canvas, "rect-root");
		const from = centerOf(rootBefore);
		await canvas.clickAt(from);
		await canvas.drag(from, { x: rectBefore.x + 50, y: rectBefore.y + 5 });
		await expect
			.poll(async () => (await boxOf(canvas, "rect-1")).y)
			.toBeGreaterThan(rectBefore.y + 30);

		await canvas.undo();

		await expect
			.poll(async () =>
				Math.abs((await boxOf(canvas, "rect-1")).y - rectBefore.y),
			)
			.toBeLessThanOrEqual(2);
		expectNear((await boxOf(canvas, "rect-root")).x, rootBefore.x);
		expectNear((await boxOf(canvas, "rect-root")).y, rootBefore.y);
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

	/**
	 * Drags the shape library's `presetId` item to `to`, runs `inspect` with the
	 * button still down, then releases. The library has to be open already.
	 */
	const dragFromLibrary = async (
		canvas: CanvasDriver,
		presetId: string,
		to: { x: number; y: number },
		inspect: () => Promise<void> = async () => {},
		{ alt = false }: { alt?: boolean } = {},
	) => {
		const toScreen = canvas.toScreen(to);
		// hover() presses from the item's own center, so the drag needs no measuring
		await canvas.page
			.locator(selectors.stencilLibraryPanelItem(presetId))
			.hover();
		await canvas.page.mouse.down();
		if (alt) {
			await canvas.page.keyboard.down("Alt");
		}
		try {
			await canvas.page.mouse.move(toScreen.x, toScreen.y, { steps: 12 });
			await inspect();
		} finally {
			await canvas.page.mouse.up();
			if (alt) {
				await canvas.page.keyboard.up("Alt");
			}
		}
	};

	test("stacks a shape dragged off the shape library where the line shows", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await canvas.openStencilLibrary();
		const rectBefore = await boxOf(canvas, "rect-1");
		const flowBefore = await boxOf(canvas, "flow-1");

		await dragFromLibrary(
			canvas,
			"rect",
			{ x: rectBefore.x + 200, y: rectBefore.y + 5 },
			async () => {
				await expect(
					canvas.page.locator(selectors.flowDropLine),
				).toHaveAttribute("data-index", "1");
				await expect(
					canvas.page.locator(selectors.flowDropTarget),
				).toHaveAttribute("data-flow-id", "flow-1");
			},
		);

		await expect(canvas.page.locator(selectors.flowDropLine)).toHaveCount(0);
		// Read against the column, not the content origin: the drag passes the
		// canvas's edge on its way in, which may scroll the view.
		await expect
			.poll(
				async () =>
					(await boxOf(canvas, "rect-1")).y - (await boxOf(canvas, "flow-1")).y,
			)
			.toBeGreaterThan(rectBefore.y - flowBefore.y + 30);
		const [placedId] = await selectedIds(canvas.page);
		const flowBox = await boxOf(canvas, "flow-1");
		expectNear((await boxOf(canvas, placedId)).x, flowBox.x + FLOW.padding);
		// Both boxes are read on each poll: the column restacks after the release.
		await expect
			.poll(async () => {
				const placed = await boxOf(canvas, placedId);
				return Math.abs(
					(await boxOf(canvas, "rect-1")).y -
						(placed.y + placed.height) -
						FLOW.gap,
				);
			})
			.toBeLessThanOrEqual(2);
	});

	test("places a shape off the shape library over the column without stacking it while Alt is held", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await canvas.openStencilLibrary();
		const rectBefore = await boxOf(canvas, "rect-1");
		const flowBefore = await boxOf(canvas, "flow-1");
		const to = { x: rectBefore.x + 200, y: rectBefore.y + 5 };

		await dragFromLibrary(
			canvas,
			"rect",
			to,
			async () => {
				await expect(canvas.page.locator(selectors.flowDropLine)).toHaveCount(
					0,
				);
			},
			{ alt: true },
		);

		await expect.poll(() => selectedIds(canvas.page)).toHaveLength(1);
		const [placedId] = await selectedIds(canvas.page);
		// Read against the column: the drag may scroll the view on its way in.
		const flowBox = await boxOf(canvas, "flow-1");
		expect((await boxOf(canvas, placedId)).x - flowBox.x).toBeGreaterThan(
			FLOW.padding + 20,
		);
		expectNear(flowBox.height, flowBefore.height);
		expectNear(
			(await boxOf(canvas, "rect-1")).y - flowBox.y,
			rectBefore.y - flowBefore.y,
		);
	});

	test("gives a text dragged off the shape library the column's inner width", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await canvas.openStencilLibrary();
		const rectBefore = await boxOf(canvas, "rect-1");

		await dragFromLibrary(canvas, "text", {
			x: rectBefore.x + 200,
			y: rectBefore.y + 5,
		});

		// The new text is selected: its outline is the box it now has.
		await expect
			.poll(async () => {
				const box = await canvas.page
					.locator(selectors.selectionOutline)
					.first()
					.boundingBox();
				return box === null ? 0 : Math.round(box.width);
			})
			.toBeGreaterThanOrEqual(FLOW.width - 2 * FLOW.padding - 2);
		const outline = await canvas.page
			.locator(selectors.selectionOutline)
			.first()
			.boundingBox();
		expect(outline?.width ?? 0).toBeLessThanOrEqual(
			FLOW.width - 2 * FLOW.padding + 2,
		);
	});

	test("takes a shape off the shape library back out of the column with one undo", async ({
		canvas,
	}) => {
		await loadFlowDoc(canvas);
		await canvas.openStencilLibrary();
		const rectBefore = await boxOf(canvas, "rect-1");
		const flowBefore = await boxOf(canvas, "flow-1");
		const objectsBefore = (await canvas.captureObjects()).length;
		await dragFromLibrary(canvas, "rect", {
			x: rectBefore.x + 200,
			y: rectBefore.y + 5,
		});
		await expect
			.poll(async () => (await boxOf(canvas, "flow-1")).height)
			.toBeGreaterThan(flowBefore.height + 30);

		await canvas.undo();

		await expect
			.poll(async () =>
				Math.abs((await boxOf(canvas, "flow-1")).height - flowBefore.height),
			)
			.toBeLessThanOrEqual(2);
		// Read against the column: the drag may scroll the view on its way in.
		expectNear(
			(await boxOf(canvas, "rect-1")).y - (await boxOf(canvas, "flow-1")).y,
			rectBefore.y - flowBefore.y,
		);
		expect((await canvas.captureObjects()).length).toBe(objectsBefore);
	});
});
