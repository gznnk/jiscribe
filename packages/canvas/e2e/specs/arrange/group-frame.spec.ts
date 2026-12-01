import { test, expect } from "../../fixtures";
import type { CanvasDriver } from "../../support/CanvasDriver";

/**
 * Where a group's frame is drawn after its members change, and what is left of a
 * group a delete thins out.
 *
 * A group's frame is fitted to its members, and a group left with one member or
 * none is removed, by the settling that runs after every edit
 * (docs/06-state-update-flow.md, "Settling"). The other group specs assert only
 * where the members go; these assert the frame as the user sees it: the box the
 * corner handles sit on once the group is selected, against the box around the
 * members' drawn corners.
 *
 * A member is reached the way a user does: the first click on it selects the
 * outermost group, and each further click goes one level down. The clicks are
 * spaced 20px apart so that no two of them pair into a double click, which would
 * open the text editor instead.
 */

type Point = { x: number; y: number };

type Box = { left: number; top: number; right: number; bottom: number };

/** How far an edge of the frame may sit from the members' box, in pixels. */
const FRAME_TOLERANCE = 1;

/**
 * The same for a rotated frame, whose corners and the members' are both carried
 * through a rotation and rounded on the way.
 */
const ROTATED_FRAME_TOLERANCE = 1.5;

/** Spacing between the clicks that walk down into a group (see the file comment). */
const CLICK_STEP = 20;

const boxAround = (points: Point[]): Box => ({
	left: Math.min(...points.map((point) => point.x)),
	top: Math.min(...points.map((point) => point.y)),
	right: Math.max(...points.map((point) => point.x)),
	bottom: Math.max(...points.map((point) => point.y)),
});

/** The largest distance between matching edges of two boxes; Infinity when either is missing. */
const boxDistance = (first: Box | null, second: Box | null): number =>
	first === null || second === null
		? Number.POSITIVE_INFINITY
		: Math.max(
				Math.abs(first.left - second.left),
				Math.abs(first.top - second.top),
				Math.abs(first.right - second.right),
				Math.abs(first.bottom - second.bottom),
			);

/** The upright box around every corner the members are drawn with. */
async function membersBox(canvas: CanvasDriver, ids: string[]): Promise<Box> {
	const corners = await Promise.all(ids.map((id) => canvas.drawnCorners(id)));
	return boxAround(corners.flat());
}

/** The upright box of the transform frame shown, or null while none is. */
async function frameBox(canvas: CanvasDriver): Promise<Box | null> {
	const corners = await canvas.transformFrameCorners();
	return corners === null ? null : boxAround(Object.values(corners));
}

/**
 * The largest distance between an edge of the shown frame and the same edge of
 * the box around `memberIds`; Infinity while no frame is shown.
 */
async function frameMismatch(
	canvas: CanvasDriver,
	memberIds: string[],
): Promise<number> {
	return boxDistance(
		await frameBox(canvas),
		await membersBox(canvas, memberIds),
	);
}

/**
 * How far a rotated frame is from fitting `memberIds`: the larger of how far the
 * farthest member corner lies outside the frame's polygon, and how far the
 * loosest frame edge lies from the member corner nearest to it. 0 for a frame
 * that encloses every corner and touches the members on all four sides;
 * Infinity while no frame is shown.
 */
async function rotatedFrameMisfit(
	canvas: CanvasDriver,
	memberIds: string[],
): Promise<number> {
	const frame = await canvas.transformFrameCorners();
	if (frame === null) {
		return Number.POSITIVE_INFINITY;
	}
	const polygon = [
		frame.topLeft,
		frame.topRight,
		frame.bottomRight,
		frame.bottomLeft,
	];
	const corners = (
		await Promise.all(memberIds.map((id) => canvas.drawnCorners(id)))
	).flat();
	// The signed area says which way the polygon winds, which a flip reverses.
	const winding = Math.sign(
		polygon.reduce((sum, point, index) => {
			const next = polygon[(index + 1) % polygon.length];
			return sum + point.x * next.y - next.x * point.y;
		}, 0),
	);
	let misfit = 0;
	polygon.forEach((start, index) => {
		const end = polygon[(index + 1) % polygon.length];
		const length = Math.hypot(end.x - start.x, end.y - start.y);
		// Positive inside the polygon, negative outside.
		const insideDistances = corners.map(
			(corner) =>
				(winding *
					((end.x - start.x) * (corner.y - start.y) -
						(end.y - start.y) * (corner.x - start.x))) /
				length,
		);
		misfit = Math.max(
			misfit,
			-Math.min(...insideDistances),
			Math.min(...insideDistances.map(Math.abs)),
		);
	});
	return misfit;
}

/** Midpoint of an object's drawn corners. */
async function drawnCenter(canvas: CanvasDriver, id: string): Promise<Point> {
	const corners = await canvas.drawnCorners(id);
	return {
		x: corners.reduce((sum, corner) => sum + corner.x, 0) / corners.length,
		y: corners.reduce((sum, corner) => sum + corner.y, 0) / corners.length,
	};
}

/**
 * Clicks down from nothing selected to `memberId`, `levels` clicks in all (the
 * outermost group, then one per level below it), stepping right from `start`,
 * and returns where the last click landed.
 */
async function selectMember(
	canvas: CanvasDriver,
	memberId: string,
	start: Point,
	levels: number,
): Promise<Point> {
	await canvas.deselect();
	await canvas.selectAt(start);
	let point = start;
	for (let level = 1; level < levels; level++) {
		point = { x: point.x + CLICK_STEP, y: point.y };
		await canvas.clickAt(point);
	}
	await expect
		.poll(() => canvas.selectedObjectIds(), {
			message: "the clicks reach the member on their own",
		})
		.toEqual([memberId]);
	return point;
}

/** Selects the outermost group from nothing selected and returns its id. */
async function selectRootGroup(
	canvas: CanvasDriver,
	memberPoint: Point,
	memberIds: string[],
): Promise<string> {
	await canvas.deselect();
	await canvas.selectAt(memberPoint);
	const selectedIds = await canvas.selectedObjectIds();
	expect(selectedIds, "one click on a member selects one group").toHaveLength(
		1,
	);
	expect(memberIds, "what the click selected is not a member").not.toContain(
		selectedIds[0],
	);
	return selectedIds[0];
}

/** Draws A (center 370,260) and B (center 630,260), 140x120 each, and groups them; the group is left selected. */
async function drawAndGroupPair(
	canvas: CanvasDriver,
): Promise<{ a: string; b: string }> {
	const a = await canvas.drawShape(
		"Rectangle",
		{ x: 300, y: 200 },
		{ x: 440, y: 320 },
	);
	await canvas.deselect();
	const b = await canvas.drawShape(
		"Rectangle",
		{ x: 560, y: 200 },
		{ x: 700, y: 320 },
	);
	await canvas.deselect();

	await canvas.drag({ x: 260, y: 160 }, { x: 740, y: 360 }, 12);
	await canvas.group();
	return { a, b };
}

test.describe("group frame", () => {
	test("fits the frame to a member dragged out of it, and undo puts both back", async ({
		canvas,
	}) => {
		const { a, b } = await drawAndGroupPair(canvas);
		const groupId = await selectRootGroup(canvas, { x: 630, y: 260 }, [a, b]);
		await expect
			.poll(() => frameMismatch(canvas, [a, b]))
			.toBeLessThanOrEqual(FRAME_TOLERANCE);
		const groupedFrame = await frameBox(canvas);

		// A goes 200px down, well below the frame's old bottom edge (320).
		const grip = await selectMember(canvas, a, { x: 370, y: 260 }, 2);
		await canvas.drag(grip, { x: grip.x, y: grip.y + 200 });
		await expect
			.poll(() => canvas.objectById(a).getAttribute("transform"))
			.toBe("matrix(1, 0, 0, 1, 370, 460)");

		expect(await selectRootGroup(canvas, { x: 630, y: 260 }, [a, b])).toBe(
			groupId,
		);
		await expect
			.poll(() => frameMismatch(canvas, [a, b]), {
				message: "the frame surrounds A where it went",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);

		await canvas.undo();
		await expect
			.poll(() => canvas.objectById(a).getAttribute("transform"), {
				message: "undo puts A back",
			})
			.toBe("matrix(1, 0, 0, 1, 370, 260)");
		await selectRootGroup(canvas, { x: 630, y: 260 }, [a, b]);
		await expect
			.poll(async () => boxDistance(await frameBox(canvas), groupedFrame), {
				message: "undo puts the frame back where grouping drew it",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);
	});

	test("fits the frame to a member resized past it", async ({ canvas }) => {
		const { a, b } = await drawAndGroupPair(canvas);
		// A's bottom-right corner goes from (440,320) to (500,420), out of the frame.
		await selectMember(canvas, a, { x: 370, y: 260 }, 2);
		await canvas.dragTransformHandle("bottomRight", { x: 500, y: 420 });
		await expect
			.poll(
				async () =>
					Math.max(...(await canvas.drawnCorners(a)).map((corner) => corner.y)),
				{ message: "A's bottom edge is past the old frame's (320)" },
			)
			.toBeGreaterThan(400);

		await selectRootGroup(canvas, { x: 630, y: 260 }, [a, b]);
		await expect
			.poll(() => frameMismatch(canvas, [a, b]), {
				message: "the frame surrounds A at its new size",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);
	});

	test("fits the frame to a text member that grows to several lines", async ({
		canvas,
	}) => {
		// The text is placed at the canvas center and grows right and down; the
		// rectangle beside it is taller than one line but shorter than four.
		const text = await canvas.placeShape("Text");
		await canvas.deselect();
		const placedText = boxAround(await canvas.drawnCorners(text));
		const rect = await canvas.drawShape(
			"Rectangle",
			{ x: placedText.left - 200, y: placedText.top - 20 },
			{ x: placedText.left - 60, y: placedText.bottom + 20 },
		);
		const rectCenter = await drawnCenter(canvas, rect);
		await canvas.selectAll();
		await canvas.group();
		await canvas.deselect();

		await canvas.replaceTextAt(
			{
				x: (placedText.left + placedText.right) / 2,
				y: (placedText.top + placedText.bottom) / 2,
			},
			"first line\nsecond line\nthird line\nfourth line",
		);
		await canvas.commitText();
		const rectBottom = boxAround(await canvas.drawnCorners(rect)).bottom;
		await expect
			.poll(async () => boxAround(await canvas.drawnCorners(text)).bottom, {
				message: "the text grows below the rectangle",
			})
			.toBeGreaterThan(rectBottom + 20);

		await selectRootGroup(canvas, rectCenter, [rect, text]);
		await expect
			.poll(() => frameMismatch(canvas, [rect, text]), {
				message: "the frame surrounds the grown text",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);
	});

	test("fits both the inner and the outer frame to a grandchild moved out of them", async ({
		canvas,
	}) => {
		// group1 = { A, B }, then group2 = { group1, C }. A center (280,210) / B (480,210) / C (680,210).
		const a = await canvas.drawShape(
			"Rectangle",
			{ x: 220, y: 160 },
			{ x: 340, y: 260 },
		);
		await canvas.deselect();
		const b = await canvas.drawShape(
			"Rectangle",
			{ x: 420, y: 160 },
			{ x: 540, y: 260 },
		);
		await canvas.deselect();
		await canvas.drag({ x: 180, y: 120 }, { x: 580, y: 300 }, 12);
		await canvas.group();
		await canvas.deselect();
		const c = await canvas.drawShape(
			"Rectangle",
			{ x: 620, y: 160 },
			{ x: 740, y: 260 },
		);
		await canvas.deselect();
		await canvas.drag({ x: 180, y: 120 }, { x: 780, y: 300 }, 12);
		await canvas.group();

		// Three clicks: group2, group1, then A. A goes 200px down.
		const grip = await selectMember(canvas, a, { x: 280, y: 210 }, 3);
		await canvas.drag(grip, { x: grip.x, y: grip.y + 200 });
		await expect
			.poll(() => canvas.objectById(a).getAttribute("transform"))
			.toBe("matrix(1, 0, 0, 1, 280, 410)");

		const outerId = await selectRootGroup(canvas, { x: 480, y: 210 }, [
			a,
			b,
			c,
		]);
		await expect
			.poll(() => frameMismatch(canvas, [a, b, c]), {
				message: "the outer frame surrounds A where it went",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);

		// A second click on B, the outer group selected, goes one level down.
		await canvas.clickAt({ x: 480 + CLICK_STEP, y: 210 });
		await expect
			.poll(
				async () => {
					const selectedIds = await canvas.selectedObjectIds();
					return (
						selectedIds.length === 1 &&
						![outerId, a, b].includes(selectedIds[0])
					);
				},
				{ message: "the second click selects the inner group" },
			)
			.toBe(true);
		await expect
			.poll(() => frameMismatch(canvas, [a, b]), {
				message: "the inner frame surrounds A where it went",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);
	});

	test("keeps a rotated frame around a member moved out of it", async ({
		canvas,
	}) => {
		const { a, b } = await drawAndGroupPair(canvas);
		// From the rotation handle above the frame's top-right corner to well below
		// the group's center line on the right: a turn of a few tens of degrees.
		await canvas.dragTransformHandle("rotation", { x: 760, y: 400 });
		await expect
			.poll(
				async () => {
					const frame = await canvas.transformFrameCorners();
					return frame === null
						? 0
						: Math.abs(frame.topRight.y - frame.topLeft.y);
				},
				{ message: "the group's frame turns" },
			)
			.toBeGreaterThan(50);
		const turnedFrame = await canvas.transformFrameCorners();
		if (turnedFrame === null) {
			throw new Error("the turned group shows no frame");
		}
		await expect
			.poll(() => rotatedFrameMisfit(canvas, [a, b]))
			.toBeLessThanOrEqual(ROTATED_FRAME_TOLERANCE);

		// A goes 150px across the group's long axis, out past the frame's side
		// (the members are 120px across that way).
		const alongX = turnedFrame.topRight.x - turnedFrame.topLeft.x;
		const alongY = turnedFrame.topRight.y - turnedFrame.topLeft.y;
		const alongLength = Math.hypot(alongX, alongY);
		const across = {
			x: (-alongY / alongLength) * 150,
			y: (alongX / alongLength) * 150,
		};
		const transformBefore = await canvas
			.objectById(a)
			.getAttribute("transform");
		const grip = await selectMember(canvas, a, await drawnCenter(canvas, a), 2);
		await canvas.drag(grip, { x: grip.x + across.x, y: grip.y + across.y });
		await expect
			.poll(() => canvas.objectById(a).getAttribute("transform"))
			.not.toBe(transformBefore);

		await selectRootGroup(canvas, await drawnCenter(canvas, b), [a, b]);
		// An upright frame around the turned members would enclose and touch them
		// too, so the turn itself is asserted.
		await expect
			.poll(
				async () => {
					const frame = await canvas.transformFrameCorners();
					return frame === null
						? Number.NaN
						: Math.atan2(
								frame.topRight.y - frame.topLeft.y,
								frame.topRight.x - frame.topLeft.x,
							);
				},
				{ message: "the frame is still turned as it was before the move" },
			)
			.toBeCloseTo(Math.atan2(alongY, alongX), 2);
		await expect
			.poll(() => rotatedFrameMisfit(canvas, [a, b]), {
				message:
					"every member corner lies inside the turned frame, which touches the members on each side",
			})
			.toBeLessThanOrEqual(ROTATED_FRAME_TOLERANCE);
	});

	test("shrinks to the two members left by a delete, and dissolves when one is left", async ({
		canvas,
	}) => {
		// A center (280,210) / B (480,210) / C (680,210), 120x100 each.
		const a = await canvas.drawShape(
			"Rectangle",
			{ x: 220, y: 160 },
			{ x: 340, y: 260 },
		);
		await canvas.deselect();
		const b = await canvas.drawShape(
			"Rectangle",
			{ x: 420, y: 160 },
			{ x: 540, y: 260 },
		);
		await canvas.deselect();
		const c = await canvas.drawShape(
			"Rectangle",
			{ x: 620, y: 160 },
			{ x: 740, y: 260 },
		);
		await canvas.deselect();
		await canvas.drag({ x: 180, y: 120 }, { x: 780, y: 300 }, 12);
		await canvas.group();

		await selectMember(canvas, c, { x: 680, y: 210 }, 2);
		await canvas.deleteSelection();
		await expect
			.poll(async () => (await canvas.captureObjects()).length)
			.toBe(2);

		const groupId = await selectRootGroup(canvas, { x: 280, y: 210 }, [a, b]);
		await expect
			.poll(() => frameMismatch(canvas, [a, b]), {
				message: "the frame shrinks to A and B",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);

		// The group is selected, so a click on B selects B.
		await canvas.clickAt({ x: 480, y: 210 });
		await expect.poll(() => canvas.selectedObjectIds()).toEqual([b]);
		await canvas.deleteSelection();
		await expect
			.poll(async () => (await canvas.captureObjects()).length)
			.toBe(1);

		await canvas.deselect();
		await canvas.selectAt({ x: 280, y: 210 });
		await expect
			.poll(() => canvas.selectedObjectIds(), {
				message: "a click on A selects A itself: no group is left around it",
			})
			.toEqual([a]);
		await expect
			.poll(() => frameMismatch(canvas, [a]))
			.toBeLessThanOrEqual(FRAME_TOLERANCE);

		await canvas.undo();
		await expect
			.poll(async () => (await canvas.captureObjects()).length, {
				message: "undo brings B back",
			})
			.toBe(2);
		expect(
			await selectRootGroup(canvas, { x: 280, y: 210 }, [a, b]),
			"undo brings back the group of two",
		).toBe(groupId);
		await expect
			.poll(() => frameMismatch(canvas, [a, b]))
			.toBeLessThanOrEqual(FRAME_TOLERANCE);
	});

	test("follows a nudged group, then a nudged member", async ({ canvas }) => {
		const { a, b } = await drawAndGroupPair(canvas);

		// The group is selected right after grouping; 3 large steps right.
		for (let step = 0; step < 3; step++) {
			await canvas.nudge("right", { large: true });
		}
		await expect
			.poll(() => canvas.objectById(a).getAttribute("transform"))
			.toBe("matrix(1, 0, 0, 1, 400, 260)");
		await expect
			.poll(() => frameMismatch(canvas, [a, b]), {
				message: "the frame follows the nudged group",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);

		// 5 large steps down for A alone, past the frame's bottom edge (320).
		await selectMember(canvas, a, { x: 400, y: 260 }, 2);
		for (let step = 0; step < 5; step++) {
			await canvas.nudge("down", { large: true });
		}
		await expect
			.poll(() => canvas.objectById(a).getAttribute("transform"))
			.toBe("matrix(1, 0, 0, 1, 400, 310)");

		await selectRootGroup(canvas, { x: 660, y: 260 }, [a, b]);
		await expect
			.poll(() => frameMismatch(canvas, [a, b]), {
				message: "the frame follows the nudged member",
			})
			.toBeLessThanOrEqual(FRAME_TOLERANCE);
	});
});
