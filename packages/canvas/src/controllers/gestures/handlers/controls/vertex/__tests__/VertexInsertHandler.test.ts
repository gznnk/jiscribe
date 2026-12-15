import { builtinObjectDocDefinitions } from "@jiscribe/doc";
import { calcPolyKeyPoints } from "@jiscribe/geometry";
import type { FrameKeyPoints, Point, PolyVertex } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import type { CanvasEvent } from "../../../../registry/GestureHandlerTypes";
import { calcSnapCandidates } from "../../../utils/snap/calcSnapCandidates";
import { VertexInsertHandler } from "../VertexInsertHandler";

const handler = new VertexInsertHandler();

const makePoly = (id: string, points: Point[]) =>
	({
		id,
		type: "polyline",
		features: builtinObjectDocDefinitions.polyline.features,
		points,
	}) as unknown;

/**
 * Build a state before a vertex-insert drag. Set snapCandidates to null to
 * disable inter-object snapping.
 */
const makeState = (points: Point[]): CanvasControllerState => {
	const poly = makePoly("poly-1", points);
	return {
		objects: { "poly-1": poly },
		rootIds: ["poly-1"],
		selection: selectionOf([]),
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
				selection: selectionOf([]),
				selectedIdsWithDescendants: new Set(),
				multiSelectGroup: null,
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
			},
		},
	} as unknown as CanvasControllerState;
};

const makeEvent = (
	type: "dragStart" | "drag" | "dragEnd",
	last: Point,
	segmentIndex = 0,
): CanvasEvent =>
	({
		type,
		targetKind: "control",
		targetId: "poly-1",
		targetAction: `vertex-insert:${segmentIndex}`,
		button: 0,
		last,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

const pointsOf = (state: CanvasControllerState) =>
	(state.objects["poly-1"] as unknown as { points: Point[] }).points;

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

describe("VertexInsertHandler - handleDragEnd", () => {
	it("computes the final state from a deep-frozen input without mutating it", () => {
		// dragStart inserts a new vertex on segment 0 at the pointer position
		const afterStart = handler.handle(
			makeState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
			makeEvent("dragStart", { x: 50, y: 0 }),
		);
		expect(pointsOf(afterStart)).toEqual([
			{ x: 0, y: 0 },
			{ x: 50, y: 0 },
			{ x: 100, y: 0 },
		]);
		expect(afterStart.drag?.kind).toBe("vertex");

		// dragEnd commits the inserted vertex at the final pointer position
		const frozen = deepFreeze(afterStart);
		const next = handler.handle(frozen, makeEvent("dragEnd", { x: 60, y: 40 }));

		expect(pointsOf(next)).toEqual([
			{ x: 0, y: 0 },
			{ x: 60, y: 40 },
			{ x: 100, y: 0 },
		]);
		// The frozen input state must be left untouched
		expect(pointsOf(frozen)[1]).toEqual({ x: 50, y: 0 });
	});

	it("commits the inserted vertex once, at dragEnd only", () => {
		const state = {
			...makeState([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]),
			commitVersion: 3,
		};
		const afterStart = handler.handle(
			state,
			makeEvent("dragStart", { x: 50, y: 0 }),
		);
		expect(afterStart.commitVersion).toBe(3);

		const next = handler.handle(
			afterStart,
			makeEvent("dragEnd", { x: 60, y: 40 }),
		);

		expect(next.commitVersion).toBe(4);
	});
});

describe("VertexInsertHandler - curved segments", () => {
	const curvedPoints = [
		{ x: 0, y: 0, handleOut: { x: 40, y: -80 } },
		{ x: 200, y: 0, handleIn: { x: -20, y: 120 } },
		{ x: 300, y: 0, handleIn: { x: 0, y: 0 } },
	] satisfies PolyVertex[];

	it("splits a curved segment so its shape holds, the new vertex starting under the pointer", () => {
		// The split point of segment 0 at t = 0.5 is (107.5, 15)
		const afterStart = handler.handle(
			makeState(curvedPoints),
			makeEvent("dragStart", { x: 107.5, y: 15 }, 0),
		);

		expect(pointsOf(afterStart)).toEqual([
			{ x: 0, y: 0, handleOut: { x: 20, y: -40 } },
			{
				x: 107.5,
				y: 15,
				handleIn: { x: -42.5, y: -25 },
				handleOut: { x: 42.5, y: 25 },
			},
			{ x: 200, y: 0, handleIn: { x: -10, y: 60 } },
			{ x: 300, y: 0, handleIn: { x: 0, y: 0 } },
		]);
		expect(afterStart.drag?.kind).toBe("vertex");
	});

	it("moves the inserted vertex with its handles, the neighbours' shortened handles kept", () => {
		const afterStart = handler.handle(
			makeState(curvedPoints),
			makeEvent("dragStart", { x: 107.5, y: 15 }, 0),
		);
		const next = handler.handle(
			afterStart,
			makeEvent("dragEnd", { x: 110, y: 50 }, 0),
		);

		expect(pointsOf(next)).toEqual([
			{ x: 0, y: 0, handleOut: { x: 20, y: -40 } },
			{
				x: 110,
				y: 50,
				handleIn: { x: -42.5, y: -25 },
				handleOut: { x: 42.5, y: 25 },
			},
			{ x: 200, y: 0, handleIn: { x: -10, y: 60 } },
			{ x: 300, y: 0, handleIn: { x: 0, y: 0 } },
		]);
	});

	it("splits a polygon's closing segment, appending the new vertex", () => {
		const polygon = {
			id: "poly-1",
			type: "polygon",
			points: [
				{ x: 0, y: 0, handleIn: { x: -60, y: 0 } },
				{ x: 100, y: 0 },
				{ x: 100, y: 100, handleOut: { x: -60, y: 0 } },
			],
			features: builtinObjectDocDefinitions.polygon.features,
		};
		const base = makeState([]);
		const baseDrag = base.drag as NonNullable<CanvasControllerState["drag"]>;
		const state = {
			...base,
			objects: { "poly-1": polygon },
			drag: {
				...baseDrag,
				startSnapshot: {
					...baseDrag.startSnapshot,
					objects: { "poly-1": polygon },
				},
			},
		} as unknown as CanvasControllerState;

		const afterStart = handler.handle(
			state,
			makeEvent("dragStart", { x: 5, y: 50 }, 2),
		);

		expect(pointsOf(afterStart)).toEqual([
			{ x: 0, y: 0, handleIn: { x: -30, y: 0 } },
			{ x: 100, y: 0 },
			{ x: 100, y: 100, handleOut: { x: -30, y: 0 } },
			{
				x: 5,
				y: 50,
				handleIn: { x: 25, y: 25 },
				handleOut: { x: -25, y: -25 },
			},
		]);
	});

	it("inserts nothing past an open line's last segment, and the drag after it moves nothing", () => {
		const state = makeState(curvedPoints);
		const afterStart = handler.handle(
			state,
			makeEvent("dragStart", { x: 50, y: -20 }, 2),
		);
		expect(afterStart).toBe(state);

		const afterDrag = handler.handle(
			afterStart,
			makeEvent("drag", { x: 70, y: 30 }, 2),
		);
		expect(afterDrag).toBe(state);
	});

	it("inserts a plain vertex on a straight segment, the neighbours' handles kept", () => {
		const afterStart = handler.handle(
			makeState(curvedPoints),
			makeEvent("dragStart", { x: 250, y: 0 }, 1),
		);
		const next = handler.handle(
			afterStart,
			makeEvent("dragEnd", { x: 250, y: 20 }, 1),
		);

		expect(pointsOf(next)).toEqual([
			{ x: 0, y: 0, handleOut: { x: 40, y: -80 } },
			{ x: 200, y: 0, handleIn: { x: -20, y: 120 } },
			{ x: 250, y: 20 },
			{ x: 300, y: 0, handleIn: { x: 0, y: 0 } },
		]);
	});
});

describe("VertexInsertHandler - snapping against the edited poly", () => {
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

	/** Inserts a vertex on segment 1 and drags it, with candidates built the way handleGesture builds them. */
	const dragInsertedVertexTo = (last: Point): Point => {
		const base = makeState(polyPoints);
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
				startSnapshot: { ...baseDrag.startSnapshot, objects, snapCandidates },
			},
		} as CanvasControllerState;

		const afterStart = handler.handle(
			state,
			makeEvent("dragStart", { x: 65, y: 40 }, 1),
		);
		const next = handler.handle(afterStart, makeEvent("drag", last, 1));
		return pointsOf(next)[2];
	};

	it("does not snap to its own bbox center", () => {
		expect(dragInsertedVertexTo({ x: 52, y: 33 })).toEqual({ x: 52, y: 33 });
	});

	it("snaps to another vertex of the same poly", () => {
		expect(dragInsertedVertexTo({ x: 33, y: 23 })).toEqual({ x: 30, y: 20 });
	});

	it("still snaps to another object's center", () => {
		expect(dragInsertedVertexTo({ x: 247, y: 153 })).toEqual({
			x: 250,
			y: 150,
		});
	});
});
