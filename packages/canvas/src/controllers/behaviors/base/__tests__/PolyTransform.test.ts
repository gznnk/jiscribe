import type { PolyVertex } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import type { PolylineState } from "../../../../states/objects/primitives/polyline/PolylineState";
import {
	rotatePolyAboutCenter,
	rotatePolyByGroup,
	transformPolyByGroup,
} from "../PolyTransform";

const makeGroup = (overrides: Partial<GroupState>): GroupState =>
	({
		id: "group-1",
		type: "group",
		cx: 0,
		cy: 0,
		width: 100,
		height: 100,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
		childIds: [],
		...overrides,
	}) as unknown as GroupState;

const makePoly = (points: PolyVertex[]): PolylineState =>
	({
		id: "poly-1",
		type: "polyline",
		points,
	}) as unknown as PolylineState;

describe("transformPolyByGroup", () => {
	it("vertices are unchanged when the group is not transformed (start=end)", () => {
		const group = makeGroup({});
		const poly = makePoly([
			{ x: 10, y: 0 },
			{ x: -10, y: 5 },
		]);

		const result = transformPolyByGroup(poly, group, group);

		expect(result.points[0].x).toBeCloseTo(10);
		expect(result.points[0].y).toBeCloseTo(0);
		expect(result.points[1].x).toBeCloseTo(-10);
		expect(result.points[1].y).toBeCloseTo(5);
	});

	it("when the group width doubles, the distance from center also doubles", () => {
		const start = makeGroup({ width: 100 });
		const end = makeGroup({ width: 200 });
		const poly = makePoly([{ x: 10, y: 0 }]);

		const result = transformPolyByGroup(poly, start, end);

		expect(result.points[0].x).toBeCloseTo(20); // (10 - 0) * (200/100)
		expect(result.points[0].y).toBeCloseTo(0);
	});

	it("preserves fields other than points", () => {
		const group = makeGroup({});
		const poly = makePoly([{ x: 1, y: 1 }]);

		const result = transformPolyByGroup(poly, group, group);

		expect(result.id).toBe("poly-1");
		expect(result.type).toBe("polyline");
	});

	it("scales each handle offset with the group and does not translate it", () => {
		const start = makeGroup({ cx: 0, cy: 0, width: 100, height: 100 });
		const end = makeGroup({ cx: 40, cy: -10, width: 200, height: 50 });
		const poly = makePoly([
			{ x: 10, y: 10, handleIn: { x: 4, y: 6 }, handleOut: { x: 0, y: 0 } },
			{ x: 20, y: 0 },
		]);

		const result = transformPolyByGroup(poly, start, end);

		expect(result.points[0].handleIn?.x).toBeCloseTo(8);
		expect(result.points[0].handleIn?.y).toBeCloseTo(3);
		expect(result.points[0].handleOut).toEqual({ x: 0, y: 0 });
		expect(result.points[1]).not.toHaveProperty("handleIn");
		expect(result.points[1]).not.toHaveProperty("handleOut");
	});

	it("undoes the start rotation, scales and reapplies the end rotation on a handle", () => {
		// Rotated 90deg: a world offset (0, 10) lies along the group's local x,
		// which doubles; turned back by 90deg it is (0, 20).
		const start = makeGroup({ width: 100, height: 100, rotation: 90 });
		const end = makeGroup({ width: 200, height: 100, rotation: 90 });
		const poly = makePoly([{ x: 0, y: 0, handleOut: { x: 0, y: 10 } }]);

		const result = transformPolyByGroup(poly, start, end);

		expect(result.points[0].handleOut?.x).toBeCloseTo(0);
		expect(result.points[0].handleOut?.y).toBeCloseTo(20);
	});

	describe("division-by-zero guard (issue #44)", () => {
		it("when startGroup's width is 0, treats groupScaleX as 1 rather than NaN/Infinity", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 0, height: 100 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 50, height: 100 });
			const poly = makePoly([
				{ x: 10, y: 20 },
				{ x: -10, y: -20 },
			]);

			const result = transformPolyByGroup(poly, startGroup, endGroup);

			for (const point of result.points) {
				expect(Number.isFinite(point.x)).toBe(true);
				expect(Number.isFinite(point.y)).toBe(true);
			}
		});

		it("when startGroup's height is 0, treats groupScaleY as 1 rather than NaN/Infinity", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 100, height: 0 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 100, height: 50 });
			const poly = makePoly([
				{ x: 10, y: 20 },
				{ x: -10, y: -20 },
			]);

			const result = transformPolyByGroup(poly, startGroup, endGroup);

			for (const point of result.points) {
				expect(Number.isFinite(point.x)).toBe(true);
				expect(Number.isFinite(point.y)).toBe(true);
			}
		});

		it("when both startGroup's width and height are 0, all vertices are finite numbers", () => {
			const startGroup = makeGroup({ cx: 0, cy: 0, width: 0, height: 0 });
			const endGroup = makeGroup({ cx: 0, cy: 0, width: 50, height: 50 });
			const poly = makePoly([
				{ x: 10, y: 20 },
				{ x: -10, y: -20 },
			]);

			const result = transformPolyByGroup(poly, startGroup, endGroup);

			for (const point of result.points) {
				expect(Number.isFinite(point.x)).toBe(true);
				expect(Number.isFinite(point.y)).toBe(true);
			}
		});
	});
});

describe("rotatePolyByGroup", () => {
	it("rotates each vertex by rotationDelta around the group center", () => {
		const group = makeGroup({ cx: 0, cy: 0, rotation: 0 });
		const poly = makePoly([{ x: 10, y: 0 }]);

		// 0deg -> 90deg: (10,0) becomes (0,10)
		const result = rotatePolyByGroup(poly, group, 90);

		expect(result.points[0].x).toBeCloseTo(0);
		expect(result.points[0].y).toBeCloseTo(10);
	});

	it("vertices are unchanged when rotationDelta is 0", () => {
		const group = makeGroup({ rotation: 45 });
		const poly = makePoly([{ x: 3, y: 7 }]);

		const result = rotatePolyByGroup(poly, group, 45);

		expect(result.points[0].x).toBeCloseTo(3);
		expect(result.points[0].y).toBeCloseTo(7);
	});
});

describe("rotatePolyAboutCenter", () => {
	it("turns each vertex clockwise on screen about the given center", () => {
		const poly = makePoly([
			{ x: 60, y: 20 },
			{ x: 50, y: 30 },
		]);

		// +90deg about (50, 20): (60,20) -> (50,30), (50,30) -> (40,20)
		const result = rotatePolyAboutCenter(poly, { x: 50, y: 20 }, 90);

		expect(result.points[0].x).toBeCloseTo(50);
		expect(result.points[0].y).toBeCloseTo(30);
		expect(result.points[1].x).toBeCloseTo(40);
		expect(result.points[1].y).toBeCloseTo(20);
	});

	it("turns each handle offset by the same angle, keeping the ones left out absent", () => {
		const poly = makePoly([
			{ x: 60, y: 20, handleOut: { x: 10, y: 0 } },
			{ x: 50, y: 30, handleIn: { x: 0, y: -5 } },
			{ x: 40, y: 40 },
		]);

		const result = rotatePolyAboutCenter(poly, { x: 50, y: 20 }, 90);

		expect(result.points[0].handleOut?.x).toBeCloseTo(0);
		expect(result.points[0].handleOut?.y).toBeCloseTo(10);
		expect(result.points[0]).not.toHaveProperty("handleIn");
		expect(result.points[1].handleIn?.x).toBeCloseTo(5);
		expect(result.points[1].handleIn?.y).toBeCloseTo(0);
		expect(result.points[2]).not.toHaveProperty("handleIn");
		expect(result.points[2]).not.toHaveProperty("handleOut");
	});

	it("keeps every other field and leaves the input untouched", () => {
		const poly = makePoly([{ x: 60, y: 20 }]);

		const result = rotatePolyAboutCenter(poly, { x: 50, y: 20 }, 180);

		expect(result).toMatchObject({ id: "poly-1", type: "polyline" });
		expect(result.points[0].x).toBeCloseTo(40);
		expect(poly.points[0]).toEqual({ x: 60, y: 20 });
	});
});
