import type { CanvasDoc } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { isConnectorShiftedWithOwners } from "../../../../rendering/layers/content/MovePreview";
import type { MovePreview } from "../../../../rendering/layers/content/MovePreview";
import type { Viewport } from "../../../../rendering/Viewport";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { isConnectorState } from "../../../../states/objects/connector/ConnectorState";
import { isGroupState } from "../../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { CanvasAction } from "../../../reducer/CanvasActions";
import { createCanvasReducer } from "../../../reducer/canvasReducer";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { isCowObjects } from "../../../utils/cowObjects";
import { calcObjectBoundingBox } from "../../../utils/extent/calcObjectBoundingBox";
import {
	calcVisibleObjectIds,
	VIEWPORT_CULL_MARGIN,
} from "../calcVisibleObjectIds";
import { createVisibilityIndex } from "../visibilityIndex";

/**
 * A long editing session through the real reducer, the visible ids checked
 * after every step against a plain walk that keeps nothing between calls.
 */

// --- the reference ---

/** Its own bundle, so no path or box comes out of a cache the index filled. */
const referenceRegistries = createTestRegistries();

const listVisibleIdsPlainly = (
	objects: Record<string, ObjectState>,
	rootIds: string[],
	{ minX, minY, width, height, zoom }: Viewport,
	movePreview: MovePreview | undefined,
): Set<string> => {
	const visibleIds = new Set<string>();
	const visit = (id: string): boolean => {
		const obj = objects[id];
		if (!obj) {
			return false;
		}
		let isVisible: boolean;
		if (isGroupState(obj)) {
			isVisible = obj.childIds.map(visit).includes(true);
		} else {
			const shiftingPreview =
				movePreview &&
				isConnectorState(obj) &&
				isConnectorShiftedWithOwners(obj, movePreview, objects)
					? movePreview
					: null;
			const bbox = calcObjectBoundingBox(
				obj,
				shiftingPreview?.startObjects ?? objects,
				referenceRegistries,
			);
			const { x, y } = shiftingPreview?.delta ?? { x: 0, y: 0 };
			isVisible =
				!bbox ||
				(bbox.left + x <= minX + width / zoom + VIEWPORT_CULL_MARGIN &&
					bbox.right + x >= minX - VIEWPORT_CULL_MARGIN &&
					bbox.top + y <= minY + height / zoom + VIEWPORT_CULL_MARGIN &&
					bbox.bottom + y >= minY - VIEWPORT_CULL_MARGIN);
		}
		if (isVisible) {
			visibleIds.add(id);
		}
		return isVisible;
	};
	rootIds.forEach(visit);
	return visibleIds;
};

// --- the document ---

const COLUMNS = 8;
const ROWS = 6;
const COLUMN_PITCH = 200;
const ROW_PITCH = 150;

const shapeCenter = (n: number): Point => ({
	x: (n % COLUMNS) * COLUMN_PITCH + 40,
	y: Math.floor(n / COLUMNS) * ROW_PITCH + 25,
});

const shapeDoc = (n: number) => ({
	id: `s${n}`,
	type: "rect",
	x: shapeCenter(n).x - 40,
	y: shapeCenter(n).y - 25,
	width: 80,
	height: 50,
});

const sideOf = (n: number, side: string) => ({
	owner: { id: `s${n}` },
	anchor: { kind: "connectPoint", id: side },
});
const centerOf = (n: number) => ({
	owner: { id: `s${n}` },
	anchor: { kind: "center" },
});

const GROUPED = [0, 1, 2, 3, 4, 5, 18, 19];

const doc = {
	version: 1,
	root: [
		{ id: "row", type: "group", children: [0, 1, 2].map(shapeDoc) },
		{
			id: "outer",
			type: "group",
			children: [
				shapeDoc(3),
				{ id: "inner", type: "group", children: [4, 5].map(shapeDoc) },
			],
		},
		{ id: "middle", type: "group", children: [18, 19].map(shapeDoc) },
		...Array.from({ length: COLUMNS * ROWS }, (_, n) => n)
			.filter((n) => !GROUPED.includes(n))
			.map(shapeDoc),
		{
			id: "straight",
			type: "connector",
			routing: "straight",
			points: [],
			source: centerOf(20),
			target: centerOf(21),
		},
		{
			id: "orthogonal",
			type: "connector",
			routing: "orthogonal",
			points: [],
			source: sideOf(20, "rightCenter"),
			target: sideOf(29, "leftCenter"),
		},
		{
			id: "bent",
			type: "connector",
			routing: "orthogonal",
			points: [
				{ x: 940, y: 325 },
				{ x: 940, y: 625 },
			],
			source: sideOf(20, "rightCenter"),
			target: sideOf(37, "leftCenter"),
		},
		{
			id: "waypoint",
			type: "connector",
			routing: "straight",
			points: [{ x: 700, y: 700 }],
			source: centerOf(28),
			target: centerOf(43),
		},
		{
			id: "loose",
			type: "connector",
			routing: "straight",
			points: [],
			source: centerOf(20),
			target: { anchor: { kind: "free", point: { x: 1300, y: 860 } } },
		},
		{
			id: "offScreen",
			type: "connector",
			routing: "straight",
			points: [],
			source: centerOf(24),
			target: centerOf(32),
		},
		{
			id: "across",
			type: "connector",
			routing: "orthogonal",
			points: [],
			source: sideOf(8, "bottomCenter"),
			target: sideOf(47, "topCenter"),
		},
		{
			id: "fromGroup",
			type: "connector",
			routing: "straight",
			points: [],
			source: centerOf(4),
			target: centerOf(18),
		},
		{
			id: "ofGroup",
			type: "connector",
			routing: "orthogonal",
			points: [],
			source: { owner: { id: "middle" }, anchor: { kind: "center" } },
			target: sideOf(32, "topCenter"),
		},
	],
} as unknown as CanvasDoc;

// --- the session ---

/** Culls to x 300..900, y 200..600: about a quarter of the document. */
const smallViewport: Viewport = {
	minX: 400,
	minY: 300,
	width: 400,
	height: 200,
	zoom: 1,
};

/** Cameras the second index is taken round, one a step. */
const TOUR: Viewport[] = [
	{ minX: -3000, minY: -3000, width: 400, height: 300, zoom: 1 },
	{ minX: 800, minY: 550, width: 300, height: 200, zoom: 1 },
	{ minX: 0, minY: 0, width: 300, height: 200, zoom: 2 },
	{ minX: 1300, minY: 700, width: 200, height: 200, zoom: 1 },
	{ minX: -200, minY: -200, width: 600, height: 400, zoom: 0.25 },
	{ minX: 560, minY: 60, width: 200, height: 100, zoom: 4 },
	{ minX: 1080, minY: 330, width: 100, height: 100, zoom: 1 },
];

const movePreviewOf = (state: CanvasControllerState) =>
	state.drag?.kind === "move" ? state.drag.movePreview : undefined;

const createSession = () => {
	const registries = createTestRegistries();
	const reducer = createCanvasReducer(registries);
	let state = createInitialControllerState(doc, registries);
	let stepCount = 0;
	const stillIndex = createVisibilityIndex();
	const touringIndex = createVisibilityIndex();
	let lastStillIds = new Set<string>();
	const seen = {
		cowFrames: 0,
		shiftedFrames: 0,
		/** Steps that made the still index walk the document anew. */
		walks: 0,
		entered: new Set<string>(),
		left: new Set<string>(),
	};

	const cull = (index: typeof stillIndex, viewport: Viewport, step: string) => {
		const { objects, rootIds } = state;
		const movePreview = movePreviewOf(state);
		const visibleIds = calcVisibleObjectIds({
			index,
			registries,
			objects,
			rootIds,
			viewport,
			movePreview,
		});
		expect([...visibleIds].sort(), step).toEqual(
			[
				...listVisibleIdsPlainly(objects, rootIds, viewport, movePreview),
			].sort(),
		);
		return visibleIds;
	};

	const check = (step: string) => {
		const { objects } = state;
		const prevLeaves = stillIndex.leaves;
		const stillIds = cull(stillIndex, smallViewport, step);
		if (stillIndex.leaves !== prevLeaves) {
			seen.walks++;
		}
		cull(touringIndex, TOUR[stepCount++ % TOUR.length], `${step}, touring`);

		if (isCowObjects(objects)) {
			seen.cowFrames++;
		}
		const movePreview = movePreviewOf(state);
		if (
			movePreview &&
			Object.values(objects).some(
				(obj) =>
					isConnectorState(obj) &&
					isConnectorShiftedWithOwners(obj, movePreview, objects),
			)
		) {
			seen.shiftedFrames++;
		}
		for (const id of stillIds) {
			if (!lastStillIds.has(id)) {
				seen.entered.add(id);
			}
		}
		for (const id of lastStillIds) {
			if (!stillIds.has(id)) {
				seen.left.add(id);
			}
		}
		lastStillIds = stillIds;
	};

	const dispatch = (action: CanvasAction, step: string = action.type) => {
		state = reducer(state, action);
		check(step);
	};

	check("load");
	// What is on screen at the start did not enter.
	seen.entered.clear();

	return {
		seen,
		read: () => state,
		dispatch,
		select: (...ids: string[]) => {
			dispatch({ type: "SET_SELECTION", ids }, `select ${ids.join()}`);
		},
		command: (commandId: string) => {
			const before = state.objects;
			dispatch({ type: "COMMAND", commandId }, commandId);
			expect(state.objects, `${commandId} changed nothing`).not.toBe(before);
		},
		/** Drags a target along `path` (the pointer's offsets from `start`), then lets go at its end unless told not to. */
		drag: (
			target: { targetKind: string; targetId: string; targetAction?: string },
			start: Point,
			path: Point[],
			{ isReleased = true }: { isReleased?: boolean } = {},
		) => {
			const gesture = (type: string, delta: Point): CanvasAction => {
				const last = { x: start.x + delta.x, y: start.y + delta.y };
				return {
					type: "GESTURE",
					gesture: {
						type,
						button: 0,
						pointerType: "mouse",
						...target,
						start,
						last,
						clientStart: start,
						clientLast: last,
						delta,
						clientDelta: delta,
						mods: { shift: false, alt: false, ctrl: true, meta: false },
					},
				} as unknown as CanvasAction;
			};
			const step = target.targetAction ?? target.targetId;
			dispatch(gesture("pressed", { x: 0, y: 0 }), `press ${step}`);
			dispatch(gesture("dragStart", path[0]), `start ${step}`);
			path.forEach((delta) => {
				dispatch(
					gesture("drag", delta),
					`drag ${step} by ${delta.x}, ${delta.y}`,
				);
			});
			if (isReleased) {
				dispatch(gesture("dragEnd", path[path.length - 1]), `drop ${step}`);
			}
		},
	};
};

/** `count` offsets evenly spaced from near the origin to `end`. */
const pathTo = (end: Point, count = 8): Point[] =>
	Array.from({ length: count }, (_, i) => ({
		x: (end.x * (i + 1)) / count,
		y: (end.y * (i + 1)) / count,
	}));

const shape = (n: number) => ({ targetKind: "object", targetId: `s${n}` });

describe("the ids culled through a long-lived index", () => {
	it("are those of a plain walk after every step of an editing session", () => {
		const session = createSession();
		const { command, dispatch, drag, read, seen, select } = session;
		const expectCowFramesOver = (run: () => void) => {
			const before = seen.cowFrames;
			run();
			expect(seen.cowFrames).toBeGreaterThan(before);
		};

		/** Steps that leave the tree alone, commits, undo and redo among them, compare instead of walking. */
		const expectNoWalkOver = (run: () => void) => {
			const before = seen.walks;
			run();
			expect(seen.walks).toBe(before);
		};

		// Pans and zooms alone: the touring index goes round every camera twice.
		for (let i = 0; i < TOUR.length * 2; i++) {
			dispatch({
				type: "SET_CAMERA",
				camera: { minX: i * 40, minY: i * 10, zoom: 1 + (i % 3) / 2 },
			});
		}

		// One shape out over the edge and back, its connectors following one end.
		select("s20");
		expectCowFramesOver(() => {
			drag(shape(20), shapeCenter(20), [
				...pathTo({ x: 900, y: 600 }),
				...pathTo({ x: 100, y: 50 }, 3),
			]);
		});
		expectNoWalkOver(() => {
			command("undo");
			command("redo");
			command("undo");
		});

		// A group's child, off screen onto it.
		select("s4");
		expectCowFramesOver(() => {
			drag(shape(4), shapeCenter(4), pathTo({ x: -250, y: 400 }));
		});

		// A selection whose connectors are shifted with it, off screen and back.
		select("s20", "s21", "s29", "s37");
		const shiftedBefore = seen.shiftedFrames;
		drag(shape(20), shapeCenter(20), [
			...pathTo({ x: -1500, y: 40 }, 12),
			...pathTo({ x: -120, y: 40 }, 5),
		]);
		expect(seen.shiftedFrames).toBeGreaterThan(shiftedBefore + 10);
		command("undo");

		// A whole group, the owner of one connector and holding the owner of another.
		select("middle");
		drag(shape(18), shapeCenter(18), pathTo({ x: 0, y: 900 }));
		command("undo");

		// Resizes: a shape across the edge, one that carries a connector over it,
		// then a group with its children.
		const resize = {
			targetKind: "control",
			targetId: "transform",
			targetAction: "resize:bottomRight",
		};
		select("s9");
		expectCowFramesOver(() => {
			drag(resize, { x: 280, y: 200 }, pathTo({ x: 300, y: 200 }));
		});
		select("s24");
		expectCowFramesOver(() => {
			const { x, y } = shapeCenter(24);
			drag(resize, { x: x + 40, y: y + 25 }, pathTo({ x: 1200, y: 0 }));
		});
		command("undo");
		select("row");
		expectCowFramesOver(() => {
			drag(resize, { x: 480, y: 50 }, pathTo({ x: 300, y: 400 }));
		});
		command("undo");
		command("undo");

		// A connector's end taken off one shape, across the canvas, onto another.
		select("orthogonal");
		expectCowFramesOver(() => {
			const { x, y } = shapeCenter(47);
			drag(
				{
					targetKind: "control",
					targetId: "orthogonal",
					targetAction: "endpoint:target",
				},
				shapeCenter(29),
				pathTo({ x: x - shapeCenter(29).x, y: y - shapeCenter(29).y }),
			);
		});
		expect(read().objects.orthogonal).toMatchObject({
			target: { owner: { id: "s47" } },
		});
		// Its new owner carries it; the one it left no longer does.
		expectNoWalkOver(() => {
			select("s47");
			drag(shape(47), shapeCenter(47), pathTo({ x: -900, y: -300 }));
			select("s29");
			drag(shape(29), shapeCenter(29), pathTo({ x: 700, y: 300 }));
			command("undo");
			command("undo");
			command("undo");
		});
		expect(read().objects.orthogonal).toMatchObject({
			target: { owner: { id: "s29" } },
		});

		// Structure: grouping, moving the group, ungrouping, deleting.
		select("s27", "s28");
		command("group");
		drag(shape(27), shapeCenter(27), pathTo({ x: 0, y: -500 }));
		command("ungroup");
		select("s20");
		command("delete");
		command("undo");
		command("redo");
		command("undo");

		// Nudges, each a commit of its own.
		select("s19");
		expectNoWalkOver(() => {
			for (let i = 0; i < 5; i++) {
				command("move-left-large");
			}
		});

		// A marquee given up with Escape, the one drag that key ends.
		drag(
			{ targetKind: "canvas", targetId: "canvas" },
			{ x: 340, y: 300 },
			pathTo({ x: 500, y: 300 }),
			{ isReleased: false },
		);
		expect(read().drag?.kind).toBe("marquee");
		dispatch({ type: "CANCEL_DRAG" }, "Escape");
		expect(read().drag?.kind).toBe("inert");

		// The session took shapes, groups and connectors over the edge both ways.
		for (const crossed of [seen.entered, seen.left]) {
			for (const id of [
				"s20",
				"s21",
				"straight",
				"orthogonal",
				"offScreen",
				"middle",
			]) {
				expect(crossed).toContain(id);
			}
		}
	});
});
