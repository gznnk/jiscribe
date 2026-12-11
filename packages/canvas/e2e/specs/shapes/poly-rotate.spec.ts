import type { Locator } from "@playwright/test";

import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";
import { selectors } from "../../support/selectors";

/**
 * A single polygon or polyline turns on the rotation knob: it stores no angle,
 * so the turn lands in its vertices (handleRotationDrag), and its frame offers
 * the knob alone, the vertex handles taking the place of the resize handles.
 * The frame keeps the angle while the shape stays selected
 * (`selectionPolyRotation`), so the knob stays where the drag left it; selecting
 * the shape again, or undo, frames it upright.
 *
 * The knob sits off the frame's corner while the angle is measured from the
 * corner itself, so the turn is read back from the vertices rather than from
 * where the knob was grabbed. The cursor is aimed the way rotate-angle.spec
 * aims it: N degrees off the direction from the center to the top right corner
 * of the vertices' bounding box. A turned frame is that box turned about its
 * center, so a second turn is aimed, and measured, on the vertices from before
 * the first with the total angle.
 */

/** Angle tolerance in degrees, absorbing the whole-degree rounding and the cursor's sub-pixel quantization */
const ANGLE_TOLERANCE_DEG = 1.5;
const POSITION_TOLERANCE_PX = 1;
/** Distance from the center to put the cursor. Free, since only the angle counts */
const CURSOR_RADIUS = 150;

/** Tolerance for the knob's mid-drag position, in px, absorbing the whole-degree rounding over its distance from the center */
const KNOB_TOLERANCE_PX = 3;

type Vertex = { x: number; y: number };

/** Center of the rotation knob, in content coordinates */
async function knobCenter(
	canvas: CanvasDriver,
	knob: Locator,
): Promise<Vertex> {
	const box = await knob.boundingBox();
	if (!box) {
		throw new Error("the rotation knob is not drawn");
	}
	return canvas.toContent({
		x: box.x + box.width / 2,
		y: box.y + box.height / 2,
	});
}

/** The drawn vertices, from the `points` attribute (content coordinates at zoom 1) */
async function readVertices(
	canvas: CanvasDriver,
	id: string,
): Promise<Vertex[]> {
	const points = await canvas.objectById(id).getAttribute("points");
	if (!points) {
		throw new Error(`${id} has no points attribute`);
	}
	return points
		.trim()
		.split(/\s+/)
		.map((pair) => {
			const [x, y] = pair.split(",").map(Number);
			return { x, y };
		});
}

const boundingFrameOf = (vertices: Vertex[]) => {
	const xs = vertices.map((vertex) => vertex.x);
	const ys = vertices.map((vertex) => vertex.y);
	const [left, right] = [Math.min(...xs), Math.max(...xs)];
	const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
	return {
		center: { x: (left + right) / 2, y: (top + bottom) / 2 },
		halfWidth: (right - left) / 2,
		halfHeight: (bottom - top) / 2,
	};
};

/** The resize handles currently drawn, as the driver's control descriptors. */
const visibleResizeHandles = async (canvas: CanvasDriver): Promise<string[]> =>
	(await canvas.visibleControlIds()).filter((descriptor) =>
		descriptor.startsWith("transform/resize:"),
	);

const toRadians = (deg: number): number => (deg * Math.PI) / 180;

/**
 * Where the knob sits on the upright frame of `vertices`: as far off the top
 * right corner of their bounding box as `knobOffset`
 */
const uprightKnobFor = (vertices: Vertex[], knobOffset: Vertex): Vertex => {
	const { center, halfWidth, halfHeight } = boundingFrameOf(vertices);
	return {
		x: center.x + halfWidth + knobOffset.x,
		y: center.y - halfHeight + knobOffset.y,
	};
};

/** How far the knob sits off the top right corner of the vertices' bounding box, while upright */
const knobOffsetOf = (vertices: Vertex[], knob: Vertex): Vertex => {
	const { center, halfWidth, halfHeight } = boundingFrameOf(vertices);
	return {
		x: knob.x - (center.x + halfWidth),
		y: knob.y - (center.y - halfHeight),
	};
};

/** Distance between two points */
const distance = (from: Vertex, to: Vertex): number =>
	Math.hypot(from.x - to.x, from.y - to.y);

/** Where to put the cursor for a turn of `degrees` on the vertices' bounding box */
const cursorForTurn = (vertices: Vertex[], degrees: number): Vertex => {
	const { center, halfWidth, halfHeight } = boundingFrameOf(vertices);
	const target = Math.atan2(-halfHeight, halfWidth) + toRadians(degrees);
	return {
		x: center.x + CURSOR_RADIUS * Math.cos(target),
		y: center.y + CURSOR_RADIUS * Math.sin(target),
	};
};

/** `vertex` turned `degrees` clockwise on screen about `center` */
const turned = (vertex: Vertex, center: Vertex, degrees: number): Vertex => {
	const radians = toRadians(degrees);
	const dx = vertex.x - center.x;
	const dy = vertex.y - center.y;
	return {
		x: center.x + dx * Math.cos(radians) - dy * Math.sin(radians),
		y: center.y + dx * Math.sin(radians) + dy * Math.cos(radians),
	};
};

/**
 * The turn that took `before` to `after` about the center of `before`'s
 * bounding box, measured on the first vertex off the center, in degrees
 * (-180 to 180]. Every vertex is checked to have turned by it.
 */
const measureTurnDeg = (before: Vertex[], after: Vertex[]): number => {
	const { center } = boundingFrameOf(before);
	const reference = before.findIndex(
		(vertex) => Math.hypot(vertex.x - center.x, vertex.y - center.y) > 1,
	);
	const angleOf = (vertex: Vertex) =>
		Math.atan2(vertex.y - center.y, vertex.x - center.x);
	let turnRad = angleOf(after[reference]) - angleOf(before[reference]);
	turnRad = Math.atan2(Math.sin(turnRad), Math.cos(turnRad));
	const turnDeg = (turnRad * 180) / Math.PI;
	before.forEach((vertex, index) => {
		const expected = turned(vertex, center, turnDeg);
		expect(Math.abs(after[index].x - expected.x)).toBeLessThanOrEqual(
			POSITION_TOLERANCE_PX,
		);
		expect(Math.abs(after[index].y - expected.y)).toBeLessThanOrEqual(
			POSITION_TOLERANCE_PX,
		);
	});
	return turnDeg;
};

test.describe("rotating a single polygon or polyline", () => {
	test("turns a polygon's vertices about their bounding box, keeps the knob turned, and undo brings both back", async ({
		canvas,
	}) => {
		const id = await canvas.drawShape(
			"Polygon",
			{ x: 400, y: 200 },
			{ x: 600, y: 360 },
		);
		const before = await readVertices(canvas, id);

		await expect(
			canvas.page.locator(selectors.transformControl("rotation")),
		).toHaveCount(1);
		expect(await visibleResizeHandles(canvas)).toEqual([]);

		// Mid-drag the knob rides the turned frame, so it sits where the turn takes
		// it rather than under the cursor or back at its start.
		const knob = canvas.page.locator(selectors.transformControl("rotation"));
		const knobStart = await knobCenter(canvas, knob);
		const knobOffset = knobOffsetOf(before, knobStart);
		const { center } = boundingFrameOf(before);
		const knobTurnedBy = (degrees: number) =>
			turned(knobStart, center, degrees);
		await canvas.dragTransformHandle("rotation", cursorForTurn(before, 90), {
			inspect: async () => {
				await expect
					.poll(async () =>
						distance(await knobCenter(canvas, knob), knobTurnedBy(90)),
					)
					.toBeLessThanOrEqual(KNOB_TOLERANCE_PX);
			},
		});

		await expect
			.poll(async () => (await readVertices(canvas, id))[0], {
				message: "the knob drag moves the vertices",
			})
			.not.toEqual(before[0]);
		const after = await readVertices(canvas, id);
		expect(after).toHaveLength(before.length);
		expect(Math.abs(measureTurnDeg(before, after) - 90)).toBeLessThanOrEqual(
			ANGLE_TOLERANCE_DEG,
		);
		// Still the knob alone once released, left where the turn took it.
		await expect(
			canvas.page.locator(selectors.transformControl("rotation")),
		).toHaveCount(1);
		expect(await visibleResizeHandles(canvas)).toEqual([]);
		expect(
			distance(await knobCenter(canvas, knob), knobTurnedBy(90)),
		).toBeLessThanOrEqual(KNOB_TOLERANCE_PX);

		// A second turn goes on from the turned frame, to the total angle.
		await canvas.dragTransformHandle("rotation", cursorForTurn(before, 135));
		await expect
			.poll(async () => (await readVertices(canvas, id))[0], {
				message: "the second knob drag moves the vertices",
			})
			.not.toEqual(after[0]);
		expect(
			Math.abs(measureTurnDeg(before, await readVertices(canvas, id)) - 135),
		).toBeLessThanOrEqual(ANGLE_TOLERANCE_DEG);
		expect(
			distance(await knobCenter(canvas, knob), knobTurnedBy(135)),
		).toBeLessThanOrEqual(KNOB_TOLERANCE_PX);

		// Undo takes the second turn back and frames the shape upright.
		await canvas.undo();
		await expect
			.poll(() => readVertices(canvas, id), {
				message: "undo puts the vertices of the first turn back",
			})
			.toEqual(after);
		await expect
			.poll(async () =>
				distance(
					await knobCenter(canvas, knob),
					uprightKnobFor(after, knobOffset),
				),
			)
			.toBeLessThanOrEqual(POSITION_TOLERANCE_PX);

		await canvas.undo();
		await expect
			.poll(() => readVertices(canvas, id), {
				message: "undo puts the vertices back",
			})
			.toEqual(before);
	});

	test("frames the turned polygon upright again once it is selected anew", async ({
		canvas,
	}) => {
		const id = await canvas.drawShape(
			"Polygon",
			{ x: 400, y: 200 },
			{ x: 600, y: 360 },
		);
		const before = await readVertices(canvas, id);
		const knob = canvas.page.locator(selectors.transformControl("rotation"));
		const knobOffset = knobOffsetOf(before, await knobCenter(canvas, knob));

		await canvas.dragTransformHandle("rotation", cursorForTurn(before, 60));
		await expect
			.poll(async () => (await readVertices(canvas, id))[0], {
				message: "the knob drag moves the vertices",
			})
			.not.toEqual(before[0]);
		const after = await readVertices(canvas, id);
		expect(
			distance(
				await knobCenter(canvas, knob),
				uprightKnobFor(after, knobOffset),
			),
		).toBeGreaterThan(KNOB_TOLERANCE_PX);

		await canvas.deselect();
		await canvas.selectAt(boundingFrameOf(after).center);
		await expect
			.poll(async () =>
				distance(
					await knobCenter(canvas, knob),
					uprightKnobFor(after, knobOffset),
				),
			)
			.toBeLessThanOrEqual(POSITION_TOLERANCE_PX);
	});

	test("turns a polyline's vertices the same way", async ({ canvas }) => {
		const id = await canvas.drawShape(
			"Polyline",
			{ x: 300, y: 300 },
			{ x: 600, y: 400 },
		);
		const before = await readVertices(canvas, id);
		expect(await visibleResizeHandles(canvas)).toEqual([]);

		await canvas.dragTransformHandle("rotation", cursorForTurn(before, 150));

		await expect
			.poll(async () => (await readVertices(canvas, id))[0], {
				message: "the knob drag moves the vertices",
			})
			.not.toEqual(before[0]);
		expect(
			Math.abs(measureTurnDeg(before, await readVertices(canvas, id)) - 150),
		).toBeLessThanOrEqual(ANGLE_TOLERANCE_DEG);
	});
});
