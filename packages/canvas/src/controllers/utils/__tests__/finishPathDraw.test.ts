import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { CanvasControllerState, CanvasMode } from "../../CanvasTypes";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import type { Stencil } from "../../ui/objects/Stencil";
import { finishPathDraw } from "../finishPathDraw";

const registries = createTestRegistries();

const A = { x: 0, y: 0 };
const B = { x: 100, y: 0 };
const C = { x: 100, y: 100 };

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
		pathPreview: {
			point: C,
			snapFeedback: null,
			axisLockFeedback: null,
			isClosing: false,
		},
		commitVersion: 3,
		...overrides,
	}) as unknown as CanvasControllerState;

const pathMode = (
	objectType: string,
	points: Point[],
	defaultOverrides?: Record<string, unknown>,
): CanvasMode => ({
	kind: "draw",
	preset: { id: objectType, objectType, defaultOverrides } as Stencil,
	path: { points, snapCandidates: { x: [], y: [] } },
});

const placedOf = (
	state: CanvasControllerState,
): (ObjectState & { points: Point[]; stroke?: unknown }) | undefined =>
	state.objects[state.rootIds[state.rootIds.length - 1]] as
		(ObjectState & { points: Point[] }) | undefined;

describe("finishPathDraw", () => {
	it("places a polyline on the path's vertices, selects it and commits once", () => {
		const state = makeState(pathMode("polyline", [A, B, C]));
		const next = finishPathDraw(state, registries);

		const placed = placedOf(next);
		expect(placed?.type).toBe("polyline");
		expect(placed?.points).toEqual([A, B, C]);
		expect(next.selection).toEqual({ objectIds: [placed?.id], part: null });
		expect(next.multiSelectGroup).toBeNull();
		expect(next.commitVersion).toBe(state.commitVersion + 1);
		expect(next.mode.kind).toBe("normal");
		expect(next.pathPreview).toBeNull();
	});

	it("places a polygon on the path's vertices, which closes by its type", () => {
		const next = finishPathDraw(
			makeState(pathMode("polygon", [A, B, C])),
			registries,
		);
		const placed = placedOf(next);
		expect(placed?.type).toBe("polygon");
		expect(placed?.points).toEqual([A, B, C]);
	});

	it("applies the armed preset's defaults", () => {
		const next = finishPathDraw(
			makeState(pathMode("polyline", [A, B], { strokeWidth: 7 })),
			registries,
		);
		expect(placedOf(next)).toMatchObject({ strokeWidth: 7 });
	});

	it("places nothing short of the type's minimum, and still disarms the tool", () => {
		const state = makeState(pathMode("polygon", [A, B]), {
			selection: selectionOf(["kept"]),
		});
		const next = finishPathDraw(state, registries);

		expect(next.objects).toBe(state.objects);
		expect(next.rootIds).toBe(state.rootIds);
		expect(next.selection).toBe(state.selection);
		expect(next.commitVersion).toBe(state.commitVersion);
		expect(next.mode.kind).toBe("normal");
		expect(next.pathPreview).toBeNull();
	});

	it("returns the state itself when no path is open", () => {
		const armed = makeState({
			kind: "draw",
			preset: { id: "polyline", objectType: "polyline" } as Stencil,
		});
		expect(finishPathDraw(armed, registries)).toBe(armed);
		const normal = makeState({ kind: "normal" });
		expect(finishPathDraw(normal, registries)).toBe(normal);
	});
});
