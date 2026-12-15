import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createInitialControllerState } from "../../../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { resetUiState } from "../../../../../utils/uiState/resetUiState";
import { calcSnapCandidates } from "../calcSnapCandidates";
import { resolveSnapCandidates } from "../resolveSnapCandidates";

const registries = createTestRegistries();

const doc = {
	version: 1,
	root: [
		{ id: "r1", type: "rect", x: 0, y: 0, width: 40, height: 20 },
		{
			id: "p1",
			type: "polyline",
			points: [
				{ x: 100, y: 100 },
				{ x: 160, y: 130 },
			],
		},
		{
			id: "c1",
			type: "connector",
			points: [
				{ x: 0, y: 200 },
				{ x: 100, y: 200 },
			],
		},
	],
} as unknown as CanvasDoc;

const freshState = (): Pick<
	CanvasControllerState,
	"objects" | "dragStartCaches"
> => {
	const { objects } = createInitialControllerState(doc, registries);
	return { objects, dragStartCaches: resetUiState().dragStartCaches };
};

describe("resolveSnapCandidates", () => {
	it("takes the candidates of every frame and polyline, and none of a connector", () => {
		const state = freshState();
		const resolved = resolveSnapCandidates(state);

		expect(Object.keys(resolved.keyPoints).sort()).toEqual(["p1", "r1"]);
		expect(resolved.snapCandidates).toEqual(
			calcSnapCandidates(state.objects, resolved.keyPoints),
		);
		expect(resolved.snapCandidates.x.map((c) => c.coordinate)).toEqual([
			0, 20, 40, 100, 130, 160,
		]);
		expect(resolved.snapCandidates.x.some((c) => c.objectId === "c1")).toBe(
			false,
		);
	});

	it("takes the candidates of a frame of a type without turnAndFlip, which carries no turn fields", () => {
		const grid = {
			id: "g1",
			type: "grid",
			features: { type: "grid", geometry: "rect", transform: { resize: true } },
			cx: 20,
			cy: 10,
			width: 40,
			height: 20,
		} as unknown as ObjectState;
		const state = {
			objects: { g1: grid },
			dragStartCaches: resetUiState().dragStartCaches,
		};

		const resolved = resolveSnapCandidates(state);

		expect(Object.keys(resolved.keyPoints)).toEqual(["g1"]);
		expect(resolved.snapCandidates.x.map((c) => c.coordinate)).toEqual([
			0, 20, 40,
		]);
	});

	it("hands back the caches it built, keyed by the object each was taken from", () => {
		const state = freshState();
		const { dragStartCaches, keyPoints, snapCandidates } =
			resolveSnapCandidates(state);

		expect(dragStartCaches.snapCandidates).toBe(snapCandidates);
		expect(dragStartCaches.keyPoints.r1).toEqual({
			stateRef: state.objects.r1,
			keyPoints: keyPoints.r1,
		});
		expect(dragStartCaches.keyPoints).not.toHaveProperty("c1");
	});

	it("reuses both caches when no object changed", () => {
		const state = freshState();
		const first = resolveSnapCandidates(state);
		const second = resolveSnapCandidates({
			...state,
			dragStartCaches: first.dragStartCaches,
		});

		expect(second.snapCandidates).toBe(first.snapCandidates);
		expect(second.dragStartCaches.keyPoints.r1).toBe(
			first.dragStartCaches.keyPoints.r1,
		);
		expect(second.dragStartCaches.keyPoints.p1).toBe(
			first.dragStartCaches.keyPoints.p1,
		);
	});

	it("recomputes only the object whose reference changed, and the candidates with it", () => {
		const state = freshState();
		const first = resolveSnapCandidates(state);
		const movedObjects = {
			...state.objects,
			r1: { ...state.objects.r1, cx: 1020 } as (typeof state.objects)["r1"],
		};
		const second = resolveSnapCandidates({
			objects: movedObjects,
			dragStartCaches: first.dragStartCaches,
		});

		expect(second.dragStartCaches.keyPoints.p1).toBe(
			first.dragStartCaches.keyPoints.p1,
		);
		expect(second.dragStartCaches.keyPoints.r1.stateRef).toBe(movedObjects.r1);
		expect(second.snapCandidates).not.toBe(first.snapCandidates);
		expect(second.snapCandidates.x.map((c) => c.coordinate)).toContain(1020);
	});

	it("recomputes the candidates when an object is gone, though every one left hits the cache", () => {
		const state = freshState();
		const first = resolveSnapCandidates(state);
		const { r1: _removed, ...remainingObjects } = state.objects;
		const second = resolveSnapCandidates({
			objects: remainingObjects,
			dragStartCaches: first.dragStartCaches,
		});

		expect(second.dragStartCaches.keyPoints).not.toHaveProperty("r1");
		expect(second.snapCandidates.x.some((c) => c.objectId === "r1")).toBe(
			false,
		);
	});

	it("computes the candidates when the cache holds keyPoints but none yet", () => {
		const state = freshState();
		const first = resolveSnapCandidates(state);
		const second = resolveSnapCandidates({
			...state,
			dragStartCaches: { ...first.dragStartCaches, snapCandidates: null },
		});

		expect(second.snapCandidates).toEqual(first.snapCandidates);
		expect(second.snapCandidates).not.toBe(first.snapCandidates);
	});
});
