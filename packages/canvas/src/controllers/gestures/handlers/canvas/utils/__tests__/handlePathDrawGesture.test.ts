import type { CanvasDoc } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type {
	CanvasControllerState,
	CanvasMode,
	SnapCandidates,
	SnapEdge,
} from "../../../../../CanvasTypes";
import { createInitialControllerState } from "../../../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import type { Stencil } from "../../../../../ui/objects/Stencil";
import type { CanvasEvent } from "../../../../registry/GestureHandlerTypes";
import {
	PATH_CLOSE_THRESHOLD_PX,
	handlePathDrawGesture,
} from "../handlePathDrawGesture";

const registries = createTestRegistries();

const NO_CANDIDATES: SnapCandidates = { x: [], y: [] };

const toolOf = (objectType: string): Stencil =>
	({ id: objectType, objectType }) as Stencil;

const drawMode = (
	objectType: string,
	points?: Point[],
	snapCandidates: SnapCandidates = NO_CANDIDATES,
): CanvasMode => ({
	kind: "draw",
	preset: toolOf(objectType),
	...(points === undefined ? {} : { path: { points, snapCandidates } }),
});

const makeState = (
	mode: CanvasMode,
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState =>
	({
		objects: {},
		rootIds: [],
		selection: selectionOf([]),
		multiSelectGroup: null,
		mode,
		pathPreview: null,
		drag: null,
		dragStartCaches: { keyPoints: {}, snapCandidates: null },
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
		commitVersion: 0,
		...overrides,
	}) as unknown as CanvasControllerState;

const makeEvent = (
	type: CanvasEvent["type"],
	last: Point,
	overrides: Record<string, unknown> = {},
): CanvasEvent =>
	({
		type,
		targetKind: "canvas",
		targetId: "canvas",
		button: type === "hover" ? -1 : 0,
		pointerType: "mouse",
		start: { x: 0, y: 0 },
		last,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
		...overrides,
	}) as unknown as CanvasEvent;

const pathPointsOf = (state: CanvasControllerState): Point[] | undefined =>
	state.mode.kind === "draw" ? state.mode.path?.points : undefined;

/** The one object a finished path added, with its vertices. */
const placedOf = (
	before: CanvasControllerState,
	after: CanvasControllerState,
): (ObjectState & { points: Point[] }) | undefined => {
	const addedIds = after.rootIds.filter((id) => !before.rootIds.includes(id));
	return addedIds.length === 1
		? (after.objects[addedIds[0]] as ObjectState & { points: Point[] })
		: undefined;
};

const A = { x: 0, y: 0 };
const B = { x: 100, y: 0 };
const C = { x: 100, y: 100 };

describe("handlePathDrawGesture", () => {
	describe("with no path open", () => {
		it("opens one on the clicked point with a polyline tool, clearing the selection", () => {
			const { objects: rectObjects } = createInitialControllerState(
				{
					version: 1,
					root: [
						{ id: "r", type: "rect", x: 200, y: 200, width: 40, height: 40 },
					],
				} as unknown as CanvasDoc,
				registries,
			);
			const rect = rectObjects.r;
			const state = makeState(drawMode("polyline"), {
				objects: { r: rect },
				rootIds: ["r"],
				selection: selectionOf(["r"]),
			});

			const next = handlePathDrawGesture(
				state,
				makeEvent("click", { x: 10, y: 20 }),
				registries,
			);

			expect(pathPointsOf(next)).toEqual([{ x: 10, y: 20 }]);
			expect(next.selection.objectIds).toEqual([]);
			expect(next.multiSelectGroup).toBeNull();
			// The candidates every later vertex snaps to, and the cache they came from
			const snapCandidates =
				next.mode.kind === "draw" ? next.mode.path?.snapCandidates : undefined;
			expect(snapCandidates?.x.length).toBeGreaterThan(0);
			expect(next.dragStartCaches.snapCandidates).toBe(snapCandidates);
			expect(next.objects).toBe(state.objects);
		});

		it("opens one with a polygon tool too", () => {
			const next = handlePathDrawGesture(
				makeState(drawMode("polygon")),
				makeEvent("click", { x: 10, y: 20 }),
				registries,
			);
			expect(pathPointsOf(next)).toEqual([{ x: 10, y: 20 }]);
		});

		it("disarms a tool that is not drawn vertex by vertex", () => {
			const next = handlePathDrawGesture(
				makeState(drawMode("rect")),
				makeEvent("click", { x: 10, y: 20 }),
				registries,
			);
			expect(next.mode.kind).toBe("normal");
			expect(next.pathPreview).toBeNull();
		});

		it.each(["hover", "pressed", "dragStart", "drag", "doubleClick"] as const)(
			"changes nothing on %s",
			(type) => {
				const state = makeState(drawMode("polyline"));
				expect(
					handlePathDrawGesture(state, makeEvent(type, A), registries),
				).toBe(state);
			},
		);

		it("changes nothing while no tool is armed", () => {
			const state = makeState({ kind: "normal" });
			expect(
				handlePathDrawGesture(state, makeEvent("hover", A), registries),
			).toBe(state);
		});
	});

	describe("hover", () => {
		it("moves the rubber band to the pointer, keeping the mode by reference", () => {
			const state = makeState(drawMode("polyline", [A, B]));
			const next = handlePathDrawGesture(
				state,
				makeEvent("hover", { x: 150, y: 70 }),
				registries,
			);
			expect(next.pathPreview).toEqual({
				point: { x: 150, y: 70 },
				snapFeedback: null,
				axisLockFeedback: null,
				isClosing: false,
			});
			expect(next.mode).toBe(state.mode);
			expect(next.objects).toBe(state.objects);
		});

		it("drops the rubber band over anything but the background", () => {
			const state = makeState(drawMode("polyline", [A, B]), {
				pathPreview: {
					point: C,
					snapFeedback: null,
					axisLockFeedback: null,
					isClosing: false,
				},
			});
			const next = handlePathDrawGesture(
				state,
				makeEvent("hover", C, { targetKind: "menu", targetId: "toolbar" }),
				registries,
			);
			expect(next.pathPreview).toBeNull();
			expect(next.mode).toBe(state.mode);
		});

		it("returns the state itself off the background with no rubber band shown", () => {
			const state = makeState(drawMode("polyline", [A, B]));
			expect(
				handlePathDrawGesture(
					state,
					makeEvent("hover", C, { targetKind: "menu", targetId: "toolbar" }),
					registries,
				),
			).toBe(state);
		});

		it("drops the rubber band on the background while Space is held for a pan", () => {
			const state = makeState(drawMode("polyline", [A, B]), {
				isPanKeyHeld: true,
				pathPreview: {
					point: C,
					snapFeedback: null,
					axisLockFeedback: null,
					isClosing: false,
				},
			});
			const next = handlePathDrawGesture(
				state,
				makeEvent("hover", C),
				registries,
			);
			expect(next.pathPreview).toBeNull();
			expect(next.mode).toBe(state.mode);
		});

		it("returns the state itself on the background with Space held and no rubber band shown", () => {
			const state = makeState(drawMode("polyline", [A, B]), {
				isPanKeyHeld: true,
			});
			expect(
				handlePathDrawGesture(state, makeEvent("hover", C), registries),
			).toBe(state);
		});

		it("locks Shift to an axis through the last vertex on a polygon too", () => {
			const next = handlePathDrawGesture(
				makeState(drawMode("polygon", [A, B])),
				makeEvent(
					"hover",
					{ x: 180, y: 10 },
					{
						mods: { shift: true, alt: false, ctrl: false, meta: false },
					},
				),
				registries,
			);
			expect(next.pathPreview?.point).toEqual({ x: 180, y: 0 });
			expect(next.pathPreview?.axisLockFeedback).toEqual({ y: 0 });
		});

		describe("snap", () => {
			const candidate = (coordinate: number, edge: SnapEdge) => ({
				objectId: "r",
				coordinate,
				edge,
				perpendicularMin: 0,
				perpendicularMax: 300,
			});
			const snapCandidates: SnapCandidates = {
				x: [candidate(203, "left")],
				y: [],
			};

			it("snaps to the candidates taken when the path opened", () => {
				const next = handlePathDrawGesture(
					makeState(drawMode("polyline", [A, B], snapCandidates)),
					makeEvent("hover", { x: 200, y: 50 }),
					registries,
				);
				expect(next.pathPreview?.point).toEqual({ x: 203, y: 50 });
				expect(next.pathPreview?.snapFeedback?.x).toHaveLength(1);
			});

			it("leaves alone the axis Shift locks", () => {
				const next = handlePathDrawGesture(
					makeState(
						drawMode("polyline", [A, B], {
							x: [],
							y: [candidate(5, "top")],
						}),
					),
					makeEvent(
						"hover",
						{ x: 200, y: 3 },
						{ mods: { shift: true, alt: false, ctrl: false, meta: false } },
					),
					registries,
				);
				expect(next.pathPreview?.point).toEqual({ x: 200, y: 0 });
				expect(next.pathPreview?.snapFeedback).toBeNull();
			});

			it("stands down while Ctrl is held", () => {
				const next = handlePathDrawGesture(
					makeState(drawMode("polyline", [A, B], snapCandidates)),
					makeEvent(
						"hover",
						{ x: 200, y: 50 },
						{
							mods: { shift: false, alt: false, ctrl: true, meta: false },
						},
					),
					registries,
				);
				expect(next.pathPreview?.point).toEqual({ x: 200, y: 50 });
				expect(next.pathPreview?.snapFeedback).toBeNull();
			});
		});

		it("lands on the first vertex near it once the path can close", () => {
			const next = handlePathDrawGesture(
				makeState(drawMode("polygon", [A, B, C])),
				makeEvent("hover", { x: PATH_CLOSE_THRESHOLD_PX - 1, y: 0 }),
				registries,
			);
			expect(next.pathPreview).toEqual({
				point: A,
				snapFeedback: null,
				axisLockFeedback: null,
				isClosing: true,
			});
		});
	});

	describe("drag", () => {
		it("leaves dragStart to the inert drag", () => {
			const state = makeState(drawMode("polyline", [A, B]));
			expect(
				handlePathDrawGesture(state, makeEvent("dragStart", C), registries),
			).toBe(state);
		});

		it("moves the rubber band with a mouse", () => {
			const state = makeState(drawMode("polyline", [A, B]));
			const next = handlePathDrawGesture(
				state,
				makeEvent("drag", C),
				registries,
			);
			expect(next.pathPreview?.point).toEqual(C);
			expect(next.mode).toBe(state.mode);
		});

		it("shows no rubber band on touch", () => {
			const state = makeState(drawMode("polyline", [A, B]));
			expect(
				handlePathDrawGesture(
					state,
					makeEvent("drag", C, { pointerType: "touch" }),
					registries,
				),
			).toBe(state);
		});
	});

	describe("click / dragEnd", () => {
		it("a click adds a vertex where it lands and drops the rubber band", () => {
			const state = makeState(drawMode("polyline", [A, B]), {
				pathPreview: {
					point: C,
					snapFeedback: null,
					axisLockFeedback: null,
					isClosing: false,
				},
			});
			const next = handlePathDrawGesture(
				state,
				makeEvent("click", C),
				registries,
			);
			expect(pathPointsOf(next)).toEqual([A, B, C]);
			expect(next.pathPreview).toBeNull();
			expect(next.commitVersion).toBe(state.commitVersion);
		});

		it("a dragEnd adds a vertex where it was released, not where it was pressed", () => {
			const next = handlePathDrawGesture(
				makeState(drawMode("polyline", [A, B])),
				makeEvent("dragEnd", C, { start: { x: 300, y: 300 } }),
				registries,
			);
			expect(pathPointsOf(next)).toEqual([A, B, C]);
		});

		it("a press on the last vertex adds nothing", () => {
			const state = makeState(drawMode("polyline", [A, B]));
			expect(
				handlePathDrawGesture(state, makeEvent("click", B), registries),
			).toBe(state);
		});

		it("a Shift click lands on the axis the rubber band was locked to", () => {
			const next = handlePathDrawGesture(
				makeState(drawMode("polygon", [A, B])),
				makeEvent(
					"click",
					{ x: 110, y: 90 },
					{
						mods: { shift: true, alt: false, ctrl: false, meta: false },
					},
				),
				registries,
			);
			expect(pathPointsOf(next)).toEqual([A, B, { x: 100, y: 90 }]);
		});

		it("a click on the first vertex closes and places a polygon", () => {
			const state = makeState(drawMode("polygon", [A, B, C]));
			const next = handlePathDrawGesture(
				state,
				makeEvent("click", { x: 3, y: 4 }),
				registries,
			);
			const placed = placedOf(state, next);
			expect(placed?.type).toBe("polygon");
			expect(placed?.points).toEqual([A, B, C]);
			expect(next.selection.objectIds).toEqual([placed?.id]);
			expect(next.mode.kind).toBe("normal");
			expect(next.commitVersion).toBe(state.commitVersion + 1);
		});

		it("a click on the first vertex ends a polyline on a copy of it", () => {
			const state = makeState(drawMode("polyline", [A, B]));
			const next = handlePathDrawGesture(
				state,
				makeEvent("click", { x: 3, y: 4 }),
				registries,
			);
			const placed = placedOf(state, next);
			expect(placed?.type).toBe("polyline");
			expect(placed?.points).toEqual([A, B, A]);
		});

		it("measures the first vertex's reach in screen px", () => {
			// 5 SVG units at zoom 2 are 10 px, past the threshold
			const state = makeState(drawMode("polygon", [A, B, C]), {
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 2 },
			});
			const next = handlePathDrawGesture(
				state,
				makeEvent("click", { x: 5, y: 0 }),
				registries,
			);
			expect(pathPointsOf(next)).toEqual([A, B, C, { x: 5, y: 0 }]);
		});

		it("a polygon short of its minimum does not close: a press near the first vertex adds one there instead", () => {
			const next = handlePathDrawGesture(
				makeState(drawMode("polygon", [A, B])),
				makeEvent("click", { x: 3, y: 4 }),
				registries,
			);
			expect(next.mode.kind).toBe("draw");
			expect(pathPointsOf(next)).toEqual([A, B, { x: 3, y: 4 }]);
		});

		it("a polyline of one vertex does not close on it", () => {
			const state = makeState(drawMode("polyline", [A]));
			expect(
				handlePathDrawGesture(state, makeEvent("click", A), registries),
			).toBe(state);
		});
	});

	describe("doubleClick", () => {
		it("places the path as it stands", () => {
			const state = makeState(drawMode("polyline", [A, B, C]));
			const next = handlePathDrawGesture(
				state,
				makeEvent("doubleClick", C),
				registries,
			);
			expect(placedOf(state, next)?.points).toEqual([A, B, C]);
			expect(next.mode.kind).toBe("normal");
		});

		it("places nothing short of the minimum, and disarms the tool", () => {
			const state = makeState(drawMode("polyline", [A]));
			const next = handlePathDrawGesture(
				state,
				makeEvent("doubleClick", A),
				registries,
			);
			expect(next.rootIds).toBe(state.rootIds);
			expect(next.commitVersion).toBe(state.commitVersion);
			expect(next.mode.kind).toBe("normal");
		});
	});
});
