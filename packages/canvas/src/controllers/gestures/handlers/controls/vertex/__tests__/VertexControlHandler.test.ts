import { builtinObjectDocDefinitions } from "@jiscribe/doc";
import { calcPolyKeyPoints } from "@jiscribe/geometry";
import type { FrameKeyPoints, Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { VERTEX_PART_KIND } from "../../../../../../rendering/objects/registry/ObjectPartKindRegistry";
import { vertexPart } from "../../../../../../rendering/objects/utils/partAddress";
import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import type { CanvasEvent } from "../../../../registry/GestureHandlerTypes";
import { calcSnapCandidates } from "../../../utils/snap/calcSnapCandidates";
import { VertexControlHandler } from "../VertexControlHandler";

const handler = new VertexControlHandler();
// A click resolves the vertex through the registry's `vertex` kind, which
// "polyline" carries as a built-in type.
const registries = createTestRegistries();

const makePoly = (id: string, points: Point[]) =>
	({
		id,
		type: "polyline",
		features: builtinObjectDocDefinitions.polyline.features,
		points,
	}) as unknown;

/**
 * Build a state during a vertex drag. Set snapCandidates to null to disable
 * inter-object snapping so that only the Shift axis-lock logic can be verified.
 */
const makeDragState = (points: Point[]): CanvasControllerState => {
	const poly = makePoly("poly-1", points);
	return {
		objects: { "poly-1": poly },
		rootIds: ["poly-1"],
		selection: selectionOf(["poly-1"]),
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
		drag: {
			kind: "inert",
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			startSnapshot: {
				objects: { "poly-1": poly },
				keyPoints: {},
				snapCandidates: null,
				selection: selectionOf(["poly-1"]),
				selectedIdsWithDescendants: new Set(),
				multiSelectGroup: null,
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
			},
		},
	} as unknown as CanvasControllerState;
};

const makeDragEvent = (
	last: Point,
	shift: boolean,
	vertexIndex = 0,
): CanvasEvent =>
	({
		type: "drag",
		targetKind: "control",
		targetId: "poly-1",
		targetPart: vertexPart(vertexIndex),
		button: 0,
		last,
		mods: { shift, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

const vertexAt = (state: CanvasControllerState, index: number) =>
	(state.objects["poly-1"] as unknown as { points: Point[] }).points[index];

/**
 * Recursively freeze a state so any mutation inside the handler throws
 * (strict mode). Guards the "handlers never mutate their input" contract.
 */
const deepFreeze = <T>(target: T): T => {
	if (target && typeof target === "object" && !Object.isFrozen(target)) {
		Object.freeze(target);
		for (const value of Object.values(target)) {
			deepFreeze(value);
		}
	}
	return target;
};

describe("VertexControlHandler - Shift axis lock", () => {
	it("without Shift, the vertex follows the cursor position and no feedback is shown", () => {
		const next = handler.handle(
			makeDragState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
			makeDragEvent({ x: 30, y: 12 }, false),
			registries,
		);
		expect(vertexAt(next, 0)).toEqual({ x: 30, y: 12 });
		expect(next.drag?.axisLockFeedback).toBeNull();
	});

	it("with Shift and horizontal dominance, locks Y to the start position and moves only X", () => {
		const next = handler.handle(
			makeDragState([
				{ x: 20, y: 30 },
				{ x: 100, y: 0 },
			]),
			makeDragEvent({ x: 70, y: 38 }, true),
			registries,
		);
		expect(vertexAt(next, 0)).toEqual({ x: 70, y: 30 });
		expect(next.drag?.axisLockFeedback).toEqual({ y: 30 });
	});

	it("with Shift and vertical dominance, locks X to the start position and moves only Y", () => {
		const next = handler.handle(
			makeDragState([
				{ x: 20, y: 30 },
				{ x: 100, y: 0 },
			]),
			makeDragEvent({ x: 25, y: 80 }, true),
			registries,
		);
		expect(vertexAt(next, 0)).toEqual({ x: 20, y: 80 });
		expect(next.drag?.axisLockFeedback).toEqual({ x: 20 });
	});

	describe("origin snap (near the start vertex)", () => {
		it("snaps to the start vertex and shows both-axis guides when the free-axis movement is within the threshold", () => {
			const next = handler.handle(
				makeDragState([
					{ x: 20, y: 30 },
					{ x: 100, y: 0 },
				]),
				// dx=4 (dominant/free axis), dy=3 -> 4 <= 6px (zoom=1), snaps to origin
				makeDragEvent({ x: 24, y: 33 }, true),
				registries,
			);
			expect(vertexAt(next, 0)).toEqual({ x: 20, y: 30 });
			expect(next.drag?.axisLockFeedback).toEqual({ x: 20, y: 30 });
		});

		it("beyond the threshold, snapping releases and it returns to single-axis lock", () => {
			const next = handler.handle(
				makeDragState([
					{ x: 20, y: 30 },
					{ x: 100, y: 0 },
				]),
				// dx=8 > 6px -> horizontal movement with Y locked
				makeDragEvent({ x: 28, y: 33 }, true),
				registries,
			);
			expect(vertexAt(next, 0)).toEqual({ x: 28, y: 30 });
			expect(next.drag?.axisLockFeedback).toEqual({ y: 30 });
		});
	});
});

describe("VertexControlHandler - handleDragEnd", () => {
	it("computes the final state from a deep-frozen input without mutating it", () => {
		const state = deepFreeze(
			makeDragState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
		);
		const event = {
			...makeDragEvent({ x: 30, y: 12 }, false),
			type: "dragEnd",
		} as CanvasEvent;

		const next = handler.handle(state, event, registries);

		expect(vertexAt(next, 0)).toEqual({ x: 30, y: 12 });
		// The frozen input state must be left untouched
		expect(vertexAt(state, 0)).toEqual({ x: 0, y: 0 });
	});

	it("moves the vertex with the handles it holds, as offsets", () => {
		const state = makeDragState([
			{ x: 0, y: 0, handleIn: { x: -5, y: 0 }, handleOut: { x: 20, y: 10 } },
			{ x: 100, y: 0 },
		] as Point[]);
		const next = handler.handle(
			state,
			makeDragEvent({ x: 30, y: 12 }, false),
			registries,
		);

		expect(vertexAt(next, 0)).toEqual({
			x: 30,
			y: 12,
			handleIn: { x: -5, y: 0 },
			handleOut: { x: 20, y: 10 },
		});
	});

	it("commits the moved vertex once", () => {
		const state = {
			...makeDragState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
			commitVersion: 3,
		};
		const event = {
			...makeDragEvent({ x: 30, y: 12 }, false),
			type: "dragEnd",
		} as CanvasEvent;

		const next = handler.handle(state, event, registries);

		expect(next.commitVersion).toBe(4);
	});

	it("commits nothing for a vertex the poly does not have", () => {
		const state = {
			...makeDragState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
			commitVersion: 3,
		};
		const event = {
			...makeDragEvent({ x: 30, y: 12 }, false, 5),
			type: "dragEnd",
		} as CanvasEvent;

		const next = handler.handle(state, event, registries);

		expect(next.objects).toBe(state.objects);
		expect(next.commitVersion).toBe(3);
	});
});

describe("VertexControlHandler - snapping against the edited poly", () => {
	// bbox (0,0)-(100,60), center (50,30)
	const polyPoints: Point[] = [
		{ x: 0, y: 0 },
		{ x: 30, y: 20 },
		{ x: 100, y: 60 },
	];
	// A rect spanning (200,100)-(300,200), center (250,150)
	const rectKeyPoints = calcPolyKeyPoints([
		{ x: 200, y: 100 },
		{ x: 300, y: 200 },
	]) as FrameKeyPoints;

	/** Runs dragStart then drag on vertex 0 with candidates built the way handleGesture builds them. */
	const dragVertex0To = (last: Point): CanvasControllerState => {
		const base = makeDragState(polyPoints);
		const baseDrag = base.drag as NonNullable<CanvasControllerState["drag"]>;
		const objects = {
			...base.objects,
			"rect-1": { id: "rect-1", type: "rect" } as unknown as ObjectState,
		};
		const snapCandidates = calcSnapCandidates(objects, {
			"poly-1": calcPolyKeyPoints(polyPoints) as FrameKeyPoints,
			"rect-1": rectKeyPoints,
		});
		const state = {
			...base,
			objects,
			drag: {
				...baseDrag,
				startSnapshot: {
					...baseDrag.startSnapshot,
					objects,
					snapCandidates,
				},
			},
		} as CanvasControllerState;

		const afterStart = handler.handle(
			state,
			{
				...makeDragEvent(polyPoints[0], false),
				type: "dragStart",
			} as CanvasEvent,
			registries,
		);
		return handler.handle(afterStart, makeDragEvent(last, false), registries);
	};

	it("does not snap to its own bbox center", () => {
		const next = dragVertex0To({ x: 52, y: 33 });

		expect(vertexAt(next, 0)).toEqual({ x: 52, y: 33 });
	});

	it("snaps to another vertex of the same poly", () => {
		const next = dragVertex0To({ x: 33, y: 23 });

		expect(vertexAt(next, 0)).toEqual({ x: 30, y: 20 });
		expect(next.drag?.snapFeedback?.x).toEqual([
			expect.objectContaining({ coordinate: 30, sourceObjectIds: ["poly-1"] }),
		]);
	});

	it("still snaps to another object's center", () => {
		const next = dragVertex0To({ x: 247, y: 153 });

		expect(vertexAt(next, 0)).toEqual({ x: 250, y: 150 });
	});
});

describe("VertexControlHandler - picking a vertex", () => {
	const clickEvent = (vertexIndex: number): CanvasEvent =>
		({
			type: "click",
			targetKind: "control",
			targetId: "poly-1",
			targetPart: vertexPart(vertexIndex),
			button: 0,
			last: { x: 0, y: 0 },
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		}) as unknown as CanvasEvent;

	it("a click on a handle of an object that is not the sole selection picks nothing", () => {
		const state = makeDragState([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		]);
		const unselected = { ...state, selection: selectionOf([]) };
		expect(handler.handle(unselected, clickEvent(1), registries)).toBe(
			unselected,
		);
	});

	it("a click picks the vertex it landed on, as one collapsed range", () => {
		const next = handler.handle(
			makeDragState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
			clickEvent(1),
			registries,
		);
		expect(next.selection.part).toEqual({
			kind: VERTEX_PART_KIND,
			ranges: [{ anchorId: "1", focusId: "1" }],
		});
	});

	it("a click on an index the object has outgrown picks nothing", () => {
		const state = makeDragState([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		]);

		// Nothing was picked, so the state is handed back as it stands rather than
		// rewritten with the same null (selectPartByClick).
		expect(handler.handle(state, clickEvent(7), registries)).toBe(state);

		const picked = handler.handle(state, clickEvent(1), registries);
		expect(
			handler.handle(picked, clickEvent(7), registries).selection.part,
		).toBeNull();
	});

	it("a dragStart drops the pick, the vertex being moved rather than addressed", () => {
		const picked = handler.handle(
			makeDragState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
			clickEvent(0),
			registries,
		);
		const next = handler.handle(
			picked,
			{
				...makeDragEvent({ x: 0, y: 0 }, false),
				type: "dragStart",
			} as CanvasEvent,
			registries,
		);
		expect(next.selection.part).toBeNull();
		expect(next.drag?.kind).toBe("vertex");
	});
});

describe("VertexControlHandler - Alt pulls curve handles out of a vertex", () => {
	type Vertex = Point & { handleIn?: Point; handleOut?: Point };

	/** A state ready for a drag on `type`, the object the sole selection. */
	const makePullState = (
		type: "polyline" | "polygon" | "connector",
		points: Vertex[],
	): CanvasControllerState => {
		const base = makeDragState(points);
		const object = {
			...(base.objects["poly-1"] as object),
			type,
			features: builtinObjectDocDefinitions[type].features,
		} as unknown as ObjectState;
		const baseDrag = base.drag as NonNullable<CanvasControllerState["drag"]>;
		return {
			...base,
			objects: { "poly-1": object },
			commitVersion: 3,
			drag: {
				...baseDrag,
				startSnapshot: {
					...baseDrag.startSnapshot,
					objects: { "poly-1": object },
				},
			},
		} as CanvasControllerState;
	};

	const altEvent = (
		type: "dragStart" | "drag" | "dragEnd",
		last: Point,
		vertexIndex: number,
		mods: Partial<CanvasEvent["mods"]> = { alt: true },
	): CanvasEvent =>
		({
			...makeDragEvent(last, false, vertexIndex),
			type,
			mods: { shift: false, alt: false, ctrl: false, meta: false, ...mods },
		}) as CanvasEvent;

	/** Runs dragStart on `vertexIndex` with Alt, then the given frames, returning every state. */
	const pull = (
		state: CanvasControllerState,
		vertexIndex: number,
		frames: {
			type: "drag" | "dragEnd";
			last: Point;
			mods?: Partial<CanvasEvent["mods"]>;
		}[],
	): CanvasControllerState[] => {
		const start = state.objects["poly-1"] as unknown as { points: Point[] };
		const states = [
			handler.handle(
				state,
				altEvent("dragStart", start.points[vertexIndex], vertexIndex),
				registries,
			),
		];
		for (const frame of frames) {
			states.push(
				handler.handle(
					states[states.length - 1],
					altEvent(frame.type, frame.last, vertexIndex, frame.mods),
					registries,
				),
			);
		}
		return states;
	};

	const threePoints: Vertex[] = [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 200, y: 0 },
	];

	it("keeps the vertex in place and pulls out a symmetric pair", () => {
		const [, , end] = pull(makePullState("polyline", threePoints), 1, [
			{ type: "drag", last: { x: 120, y: 30 } },
			{ type: "dragEnd", last: { x: 130, y: 40 } },
		]);

		expect(vertexAt(end, 1)).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: -30, y: -40 },
			handleOut: { x: 30, y: 40 },
		});
		expect(end.commitVersion).toBe(4);
	});

	it("commits once, on dragEnd only", () => {
		const [afterStart, afterDrag] = pull(
			makePullState("polyline", threePoints),
			1,
			[{ type: "drag", last: { x: 120, y: 30 } }],
		);

		expect(afterStart.commitVersion).toBe(3);
		expect(afterDrag.commitVersion).toBe(3);
	});

	it("picks the vertex at dragStart, so its handles show once released", () => {
		const [afterStart] = pull(makePullState("polyline", threePoints), 1, []);

		expect(afterStart.selection.part).toEqual({
			kind: VERTEX_PART_KIND,
			ranges: [{ anchorId: "1", focusId: "1" }],
		});
		expect(afterStart.drag).toMatchObject({
			kind: "vertex",
			vertexMode: "pullHandles",
		});
	});

	it("pulls out only the handle a polyline's end uses", () => {
		const first = pull(makePullState("polyline", threePoints), 0, [
			{ type: "dragEnd", last: { x: 20, y: 10 } },
		])[1];
		expect(vertexAt(first, 0)).toEqual({
			x: 0,
			y: 0,
			handleOut: { x: 20, y: 10 },
		});

		const last = pull(makePullState("polyline", threePoints), 2, [
			{ type: "dragEnd", last: { x: 220, y: 10 } },
		])[1];
		expect(vertexAt(last, 2)).toEqual({
			x: 200,
			y: 0,
			handleIn: { x: -20, y: -10 },
		});
	});

	it("pulls out both handles at a polygon's first vertex", () => {
		const end = pull(makePullState("polygon", threePoints), 0, [
			{ type: "dragEnd", last: { x: 20, y: 10 } },
		])[1];

		expect(vertexAt(end, 0)).toEqual({
			x: 0,
			y: 0,
			handleIn: { x: -20, y: -10 },
			handleOut: { x: 20, y: 10 },
		});
	});

	it("drops the unused handle a polyline's end already held, and overwrites the other", () => {
		const state = makePullState("polyline", [
			{ x: 0, y: 0, handleIn: { x: -1, y: 1 }, handleOut: { x: 5, y: 5 } },
			{ x: 100, y: 0 },
		]);
		const end = pull(state, 0, [
			{ type: "dragEnd", last: { x: 20, y: 10 } },
		])[1];

		expect(vertexAt(end, 0)).toEqual({
			x: 0,
			y: 0,
			handleOut: { x: 20, y: 10 },
		});
	});

	it("puts the vertex back as it was and commits nothing when released on the vertex", () => {
		const startVertex = {
			x: 100,
			y: 0,
			handleIn: { x: -5, y: 0 },
			handleOut: { x: 9, y: 9 },
		};
		const state = makePullState("polyline", [
			{ x: 0, y: 0 },
			startVertex,
			{ x: 200, y: 0 },
		]);
		const [, afterDrag, end] = pull(state, 1, [
			{ type: "drag", last: { x: 130, y: 40 } },
			{ type: "dragEnd", last: { x: 100, y: 0 } },
		]);

		expect(vertexAt(afterDrag, 1)).not.toEqual(startVertex);
		expect(vertexAt(end, 1)).toEqual(startVertex);
		expect(end.commitVersion).toBe(3);
	});

	it("locks the handle to an axis through the vertex with Shift", () => {
		const end = pull(makePullState("polyline", threePoints), 1, [
			{ type: "dragEnd", last: { x: 140, y: 8 }, mods: { shift: true } },
		])[1];

		expect(vertexAt(end, 1)).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: -40, y: 0 },
			handleOut: { x: 40, y: 0 },
		});
		expect(end.drag?.axisLockFeedback).toEqual({ y: 0 });
	});

	it("keeps pulling when Alt is let go mid-drag", () => {
		const end = pull(makePullState("polyline", threePoints), 1, [
			{ type: "drag", last: { x: 120, y: 30 }, mods: { alt: false } },
			{ type: "dragEnd", last: { x: 130, y: 40 }, mods: { alt: false } },
		])[2];

		expect(vertexAt(end, 1)).toEqual({
			x: 100,
			y: 0,
			handleIn: { x: -30, y: -40 },
			handleOut: { x: 30, y: 40 },
		});
	});

	it("moves a connector's vertex as before, Alt or not", () => {
		const [afterStart, end] = pull(makePullState("connector", threePoints), 1, [
			{ type: "dragEnd", last: { x: 130, y: 40 } },
		]);

		expect(afterStart.drag).not.toHaveProperty("vertexMode");
		expect(vertexAt(end, 1)).toEqual({ x: 130, y: 40 });
	});

	it("moves the vertex as before when the object is not the sole selection", () => {
		const state = {
			...makePullState("polyline", threePoints),
			selection: selectionOf([]),
		};
		const end = pull(state, 1, [
			{ type: "dragEnd", last: { x: 130, y: 40 } },
		])[1];

		expect(vertexAt(end, 1)).toEqual({ x: 130, y: 40 });
	});
});
