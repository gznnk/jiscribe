import type { Page } from "@playwright/test";

import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";

/**
 * The cursor while a drag is held, and the cursors of a line's arrowheads and
 * of a connector's label.
 *
 * A drag shows the cursor of what it was pressed on wherever the pointer goes
 * (useDragCursorLock), including after the handle has left the pointer: a
 * rotation knob, a resize handle pulled sideways. What the browser draws is
 * not observable here; the computed `cursor` of the element under the pointer
 * is what it draws from.
 */

/** Computed cursor of the element at a screen point. */
const cursorAt = (page: Page, screen: { x: number; y: number }) =>
	page.evaluate(({ x, y }) => {
		const element = document.elementFromPoint(x, y);
		return element ? getComputedStyle(element).cursor : null;
	}, screen);

/** Screen center of the first element a selector matches. */
const centerOf = async (page: Page, selector: string) => {
	const box = await page.locator(selector).first().boundingBox();
	if (!box) {
		throw new Error(`${selector} is not laid out`);
	}
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Press at one screen point, move to another, run `inspect` while held, release. */
const holdDrag = async (
	page: Page,
	from: { x: number; y: number },
	to: { x: number; y: number },
	inspect: () => Promise<void>,
	button: "left" | "middle" = "left",
) => {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down({ button });
	await page.mouse.move(to.x, to.y, { steps: 10 });
	try {
		await inspect();
	} finally {
		await page.mouse.up({ button });
	}
};

const drawSelectedRect = (canvas: CanvasDriver) =>
	canvas.drawShape("Rectangle", { x: 400, y: 200 }, { x: 600, y: 320 });

/** A screen point over the empty background, below the drawn rect. */
const EMPTY_CONTENT_POINT = { x: 300, y: 600 };

test.describe("cursor held through a drag", () => {
	test("a resize handle pulled off itself keeps its resize cursor until release", async ({
		canvas,
		page,
	}) => {
		await drawSelectedRect(canvas);
		const handle = await centerOf(page, '[data-action="resize:rightCenter"]');
		const away = { x: handle.x + 60, y: handle.y + 250 };

		await holdDrag(page, handle, away, async () => {
			await expect.poll(() => cursorAt(page, away)).toBe("ew-resize");
		});
		await expect.poll(() => cursorAt(page, away)).not.toBe("ew-resize");
	});

	test("the rotation knob shows grabbing while it turns", async ({
		canvas,
		page,
	}) => {
		await drawSelectedRect(canvas);
		const knob = await centerOf(page, '[data-action="rotation"]');
		const turned = { x: knob.x + 40, y: knob.y + 120 };

		await holdDrag(page, knob, turned, async () => {
			await expect.poll(() => cursorAt(page, turned)).toBe("grabbing");
		});
	});

	test("a shape body shows the plain arrow, held while it moves", async ({
		canvas,
		page,
	}) => {
		const id = await drawSelectedRect(canvas);
		await canvas.deselect();
		const body = await centerOf(page, `[data-kind="object"][data-id="${id}"]`);
		const moved = { x: body.x + 50, y: body.y + 30 };

		// Named by nothing, so `auto`; held as `default` (resolveDragCursor).
		expect(await cursorAt(page, body)).toBe("auto");
		await holdDrag(page, body, moved, async () => {
			await expect.poll(() => cursorAt(page, moved)).toBe("default");
		});
		await expect.poll(() => cursorAt(page, moved)).toBe("auto");
	});

	test("a middle-button pan shows grabbing, over shapes too", async ({
		canvas,
		page,
	}) => {
		const id = await drawSelectedRect(canvas);
		await canvas.deselect();
		const from = canvas.toScreen(EMPTY_CONTENT_POINT);
		const body = await centerOf(page, `[data-kind="object"][data-id="${id}"]`);

		await holdDrag(
			page,
			from,
			{ x: from.x + 40, y: from.y + 20 },
			async () => {
				await expect
					.poll(() => cursorAt(page, { x: from.x + 40, y: from.y + 20 }))
					.toBe("grabbing");
				await expect.poll(() => cursorAt(page, body)).toBe("grabbing");
			},
			"middle",
		);
	});
});

test.describe("connector label cursor", () => {
	test("a connector's label shows the plain arrow, held while it is dragged", async ({
		canvas,
		page,
	}) => {
		await canvas.page.evaluate((text) => {
			const hook = (
				window as unknown as { __setHarnessDoc?: (docText: string) => void }
			).__setHarnessDoc;
			if (!hook) {
				throw new Error("__setHarnessDoc is undefined");
			}
			hook(text);
		}, LABELED_CONNECTOR_DOC);

		const label = await centerOf(page, '[data-kind="connector"] div');
		expect(await cursorAt(page, label)).toBe("auto");

		const dragged = { x: label.x + 30, y: label.y + 40 };
		await holdDrag(page, label, dragged, async () => {
			await expect.poll(() => cursorAt(page, dragged)).toBe("default");
		});
	});
});

test.describe("arrowhead cursor", () => {
	test("a connector's arrowhead shows the line's pointer and a polyline's the shape's plain arrow", async ({
		canvas,
		page,
	}) => {
		await canvas.page.evaluate((text) => {
			const hook = (
				window as unknown as { __setHarnessDoc?: (docText: string) => void }
			).__setHarnessDoc;
			if (!hook) {
				throw new Error("__setHarnessDoc is undefined");
			}
			hook(text);
		}, ARROWHEAD_DOC);

		// The element's own cursor: where a connector runs straight, its segment's
		// slide band is laid over the head and takes the pointer there.
		const ownCursor = (selector: string) =>
			page
				.locator(selector)
				.first()
				.evaluate((element) => getComputedStyle(element).cursor);
		expect(await ownCursor('polygon[data-kind="connector"][data-id="c"]')).toBe(
			"pointer",
		);
		expect(await ownCursor('polygon[data-kind="object"][data-id="p"]')).toBe(
			"auto",
		);
	});
});

/** Two boxes joined by a connector, and a polyline, both ending in a filled triangle. */
const ARROWHEAD_DOC = JSON.stringify({
	version: 1,
	root: [
		{ id: "a", type: "rect", x: 100, y: 100, width: 120, height: 80 },
		{ id: "b", type: "rect", x: 500, y: 100, width: 120, height: 80 },
		{
			id: "c",
			type: "connector",
			strokeWidth: 4,
			endArrow: "FilledTriangle",
			source: {
				owner: { id: "a" },
				anchor: { kind: "connectPoint", id: "rightCenter" },
			},
			target: {
				owner: { id: "b" },
				anchor: { kind: "connectPoint", id: "leftCenter" },
			},
		},
		{
			id: "p",
			type: "polyline",
			strokeWidth: 4,
			endArrow: "FilledTriangle",
			points: [
				{ x: 100, y: 400 },
				{ x: 500, y: 400 },
			],
		},
	],
});

/** Two boxes joined by a connector carrying a label. */
const LABELED_CONNECTOR_DOC = JSON.stringify({
	version: 1,
	root: [
		{ id: "a", type: "rect", x: 100, y: 100, width: 120, height: 80 },
		{ id: "b", type: "rect", x: 500, y: 100, width: 120, height: 80 },
		{
			id: "c",
			type: "connector",
			label: { text: "label" },
			source: {
				owner: { id: "a" },
				anchor: { kind: "connectPoint", id: "rightCenter" },
			},
			target: {
				owner: { id: "b" },
				anchor: { kind: "connectPoint", id: "leftCenter" },
			},
		},
	],
});
