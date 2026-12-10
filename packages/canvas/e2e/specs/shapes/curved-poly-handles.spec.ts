import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";

/**
 * A person edits a curved polygon's or polyline's handles on the canvas: a
 * picked vertex shows its handles, dragging a handle's knob reshapes the curve
 * and the saved handle, an Alt-drag on a vertex pulls a pair of handles out of
 * a straight corner, and a curved segment's insert handle splits it.
 */

type Vertex = {
	x: number;
	y: number;
	handleIn?: { x: number; y: number };
	handleOut?: { x: number; y: number };
};

const docText = JSON.stringify({
	version: 1,
	root: [
		{
			// An S-shaped polyline through (550, 200)
			id: "wave",
			type: "polyline",
			points: [
				{ x: 450, y: 200, handleOut: { x: 0, y: -120 } },
				{ x: 650, y: 200, handleIn: { x: 0, y: 120 } },
			],
			strokeWidth: 2,
		},
		{
			id: "zigzag",
			type: "polyline",
			points: [
				{ x: 150, y: 450 },
				{ x: 300, y: 400 },
				{ x: 450, y: 450 },
			],
			strokeWidth: 2,
		},
	],
});

async function loadDoc(canvas: CanvasDriver) {
	await canvas.page.evaluate((text) => {
		const hook = (
			window as unknown as { __setHarnessDoc?: (docText: string) => void }
		).__setHarnessDoc;
		if (!hook) {
			throw new Error(
				"__setHarnessDoc is undefined (harness hook not installed)",
			);
		}
		hook(text);
	}, docText);
	await expect(canvas.objectById("wave")).toHaveCount(1);
}

/** The vertices the saved document holds for `id`. */
async function savedPoints(
	canvas: CanvasDriver,
	id: string,
): Promise<Vertex[]> {
	const doc = await canvas.savedDoc();
	const object = (
		doc.root as unknown as { id: string; points: Vertex[] }[]
	).find((entry) => entry.id === id);
	if (!object) {
		throw new Error(`${id} is not in the saved document`);
	}
	return object.points;
}

const controlOf = (
	canvas: CanvasDriver,
	id: string,
	attribute: "data-part" | "data-action",
	value: string,
) =>
	canvas.page.locator(
		`[data-kind="control"][data-id="${id}"][${attribute}="${value}"]`,
	);

/** The center of a control, in content coordinates. */
async function centerOf(
	canvas: CanvasDriver,
	control: ReturnType<typeof controlOf>,
): Promise<{ x: number; y: number }> {
	await expect(control).toBeVisible();
	const box = await control.boundingBox();
	if (!box) {
		throw new Error("cannot locate the control");
	}
	return canvas.toContent({
		x: box.x + box.width / 2,
		y: box.y + box.height / 2,
	});
}

/** Selects `id` at `point` and picks its vertex `vertexIndex`. */
async function pickVertex(
	canvas: CanvasDriver,
	id: string,
	point: { x: number; y: number },
	vertexIndex: number,
) {
	await canvas.selectAt(point);
	const vertexKnob = controlOf(
		canvas,
		id,
		"data-part",
		`vertex:${vertexIndex}`,
	);
	await canvas.clickAt(await centerOf(canvas, vertexKnob));
}

test.describe("editing the handles of curved polygons and polylines", () => {
	test.beforeEach(async ({ canvas }) => {
		await loadDoc(canvas);
	});

	test("picking a vertex shows the knobs of its handles", async ({
		canvas,
	}) => {
		await canvas.selectAt({ x: 550, y: 200 });
		await expect(
			canvas.page.locator('[data-action^="vertex-handle:"]'),
		).toHaveCount(0);

		await canvas.clickAt(
			await centerOf(
				canvas,
				controlOf(canvas, "wave", "data-part", "vertex:0"),
			),
		);

		const knob = controlOf(
			canvas,
			"wave",
			"data-action",
			"vertex-handle:0:out",
		);
		await expect(knob).toHaveCount(1);
		const center = await centerOf(canvas, knob);
		expect(center.x).toBeCloseTo(450, 0);
		expect(center.y).toBeCloseTo(80, 0);
	});

	test("dragging a handle's knob reshapes the curve and the saved handle", async ({
		canvas,
	}) => {
		await pickVertex(canvas, "wave", { x: 550, y: 200 }, 0);
		const pathBefore = await canvas.objectById("wave").getAttribute("d");

		const knob = controlOf(
			canvas,
			"wave",
			"data-action",
			"vertex-handle:0:out",
		);
		await canvas.drag(await centerOf(canvas, knob), { x: 500, y: 100 });

		await expect
			.poll(async () => canvas.objectById("wave").getAttribute("d"))
			.not.toBe(pathBefore);
		const [start] = await savedPoints(canvas, "wave");
		expect(start.x).toBe(450);
		expect(start.y).toBe(200);
		expect(start.handleOut?.x).toBeCloseTo(50, 0);
		expect(start.handleOut?.y).toBeCloseTo(-100, 0);
		// The vertex stays picked, its knob under the pointer
		await expect(knob).toHaveCount(1);
	});

	test("an Alt-drag on a straight corner pulls out a pair of handles", async ({
		canvas,
	}) => {
		await expect(canvas.objectById("zigzag")).toHaveJSProperty(
			"tagName",
			"polyline",
		);
		await canvas.selectAt({ x: 225, y: 425 });
		const vertexKnob = controlOf(canvas, "zigzag", "data-part", "vertex:1");
		const from = await centerOf(canvas, vertexKnob);

		await canvas.page.keyboard.down("Alt");
		await canvas.drag(from, { x: 360, y: 400 });
		await canvas.page.keyboard.up("Alt");

		await expect(canvas.objectById("zigzag")).toHaveJSProperty(
			"tagName",
			"path",
		);
		await expect(canvas.objectById("zigzag")).toHaveAttribute("d", / C /);
		const [, corner] = await savedPoints(canvas, "zigzag");
		expect(corner.x).toBe(300);
		expect(corner.y).toBe(400);
		expect(corner.handleOut?.x).toBeCloseTo(60, 0);
		expect(corner.handleOut?.y).toBeCloseTo(0, 0);
		expect(corner.handleIn?.x).toBeCloseTo(-60, 0);
		expect(corner.handleIn?.y).toBeCloseTo(0, 0);
		// The corner is picked, so its new handles show
		await expect(
			canvas.page.locator(
				'[data-id="zigzag"][data-action^="vertex-handle:1:"]',
			),
		).toHaveCount(2);
	});

	test("dragging a curved segment's insert handle adds a vertex on the curve", async ({
		canvas,
	}) => {
		await canvas.selectAt({ x: 550, y: 200 });
		const insertKnob = controlOf(
			canvas,
			"wave",
			"data-action",
			"vertex-insert:0",
		);
		const center = await centerOf(canvas, insertKnob);
		// The curve's point at t = 0.5
		expect(center.x).toBeCloseTo(550, 0);
		expect(center.y).toBeCloseTo(200, 0);

		await canvas.drag(center, { x: 550, y: 260 });

		await expect(
			canvas.page.locator('[data-id="wave"][data-part="vertex:2"]'),
		).toHaveCount(1);
		const points = await savedPoints(canvas, "wave");
		expect(points).toHaveLength(3);
		expect(points[1].x).toBeCloseTo(550, 0);
		expect(points[1].y).toBeCloseTo(260, 0);
		// The neighbours' handles are halved by the split
		expect(points[0].handleOut).toEqual({ x: 0, y: -60 });
		expect(points[2].handleIn).toEqual({ x: 0, y: 60 });
	});
});
