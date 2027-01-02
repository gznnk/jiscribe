import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * A polygon or polyline whose vertices carry `handleIn` / `handleOut` is drawn
 * as a `<path>` of cubic Béziers, and keeps those handles through the edits a
 * person makes: a move carries them unchanged, the rotation knob turns them
 * with the vertices, and the saved document still holds them. A shape with no
 * curve keeps the element it has always been drawn with.
 */

type Vertex = {
	x: number;
	y: number;
	handleIn?: { x: number; y: number };
	handleOut?: { x: number; y: number };
};

/** A polygon whose closing segment bulges out to the left of x = 150. */
const BLOB_POINTS: Vertex[] = [
	{ x: 150, y: 150, handleIn: { x: -60, y: 0 } },
	{ x: 350, y: 150 },
	{ x: 350, y: 300 },
	{ x: 150, y: 300, handleOut: { x: -60, y: 0 } },
];

/** An S-shaped polyline through (550, 200), with an arrowhead at its end. */
const WAVE_POINTS: Vertex[] = [
	{ x: 450, y: 200, handleOut: { x: 0, y: -120 } },
	{ x: 650, y: 200, handleIn: { x: 0, y: 120 } },
];

const docText = JSON.stringify({
	version: 1,
	root: [
		{ id: "blob", type: "polygon", points: BLOB_POINTS },
		{
			id: "wave",
			type: "polyline",
			points: WAVE_POINTS,
			strokeWidth: 2,
			endArrow: "FilledTriangle",
		},
		{
			id: "plain",
			type: "polygon",
			points: [
				{ x: 150, y: 400 },
				{ x: 300, y: 400 },
				{ x: 225, y: 500 },
			],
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
	await expect(canvas.objectById("blob")).toHaveCount(1);
}

/** The numbers of a path's `d`, in order. */
const pathNumbers = (d: string): number[] =>
	(d.match(/-?[\d.]+(?:e[+-]?\d+)?/g) ?? []).map(Number);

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

test.describe("curved polygons and polylines", () => {
	test.beforeEach(async ({ canvas }) => {
		await loadDoc(canvas);
	});

	test("draws a curved shape as a path of cubics and a straight one as before", async ({
		canvas,
	}) => {
		const blob = canvas.objectById("blob");
		await expect(blob).toHaveJSProperty("tagName", "path");
		await expect(blob).toHaveAttribute(
			"d",
			"M 150,150 L 350,150 L 350,300 L 150,300 C 90,300 90,150 150,150 Z",
		);
		const wave = canvas.objectById("wave");
		await expect(wave).toHaveJSProperty("tagName", "path");
		await expect(wave).toHaveAttribute(
			"d",
			/^M 450,200 C 450,80 650,320 650,200$/,
		);

		const plain = canvas.objectById("plain");
		await expect(plain).toHaveJSProperty("tagName", "polygon");
		await expect(plain).toHaveAttribute("points", "150,400 300,400 225,500");
	});

	test("a move keeps the curve's shape and the saved handles", async ({
		canvas,
	}) => {
		const before = pathNumbers(
			(await canvas.objectById("blob").getAttribute("d")) ?? "",
		);

		await canvas.selectAt({ x: 250, y: 225 });
		await canvas.drag({ x: 250, y: 225 }, { x: 310, y: 265 });

		await expect
			.poll(async () => canvas.objectById("blob").getAttribute("d"))
			.not.toBe(
				"M 150,150 L 350,150 L 350,300 L 150,300 C 90,300 90,150 150,150 Z",
			);
		const after = pathNumbers(
			(await canvas.objectById("blob").getAttribute("d")) ?? "",
		);
		const deltaX = after[0] - before[0];
		const deltaY = after[1] - before[1];
		expect(deltaX).not.toBe(0);
		after.forEach((value, index) => {
			expect(value - before[index]).toBeCloseTo(
				index % 2 === 0 ? deltaX : deltaY,
				6,
			);
		});

		const saved = await savedPoints(canvas, "blob");
		expect(saved[0].handleIn).toEqual({ x: -60, y: 0 });
		expect(saved[3].handleOut).toEqual({ x: -60, y: 0 });
		expect(saved[0].x).toBeCloseTo(150 + deltaX, 6);
	});

	test("the rotation knob turns the handles with the vertices", async ({
		canvas,
	}) => {
		await canvas.selectAt({ x: 550, y: 200 });
		await expect(
			canvas.page.locator(selectors.transformControl("rotation")),
		).toHaveCount(1);

		// Straight down from the frame's center, a quarter turn and a bit from
		// the knob's corner: the turn is read back from the saved handles.
		const pathBefore = await canvas.objectById("wave").getAttribute("d");
		await canvas.dragTransformHandle("rotation", { x: 550, y: 400 });

		await expect
			.poll(async () => canvas.objectById("wave").getAttribute("d"))
			.not.toBe(pathBefore);
		const [start, end] = await savedPoints(canvas, "wave");
		const startHandle = start.handleOut;
		const endHandle = end.handleIn;
		expect(startHandle).toBeDefined();
		expect(endHandle).toBeDefined();
		// Both offsets keep their length, and stay opposite each other.
		expect(Math.hypot(startHandle!.x, startHandle!.y)).toBeCloseTo(120, 0);
		expect(startHandle!.x).toBeCloseTo(-endHandle!.x, 1);
		expect(startHandle!.y).toBeCloseTo(-endHandle!.y, 1);
		// And turned by the same angle the vertices were.
		const vertexAngle = Math.atan2(end.y - start.y, end.x - start.x);
		const handleAngle = Math.atan2(startHandle!.y, startHandle!.x);
		const relative = Math.atan2(
			Math.sin(handleAngle - vertexAngle),
			Math.cos(handleAngle - vertexAngle),
		);
		expect(relative).toBeCloseTo(-Math.PI / 2, 1);
		await expect(canvas.objectById("wave")).toHaveAttribute("d", / C /);
	});
});
