import { describe, it, expect } from "vitest";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../states/objects/primitives/group/GroupState";
import { MIN_GROUP_DIMENSION } from "../../../states/utils/groupDimensions";
import { updateGroupBounds } from "../updateGroupBounds";

const rect = (
	id: string,
	cx: number,
	cy: number,
	width: number,
	height: number,
): ObjectState =>
	({
		id,
		type: "rect",
		cx,
		cy,
		width,
		height,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as ObjectState;

const group = (id: string, childIds: string[]): GroupState =>
	({
		id,
		type: "group",
		childIds,
		cx: 0,
		cy: 0,
		width: 0,
		height: 0,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as GroupState;

describe("updateGroupBounds", () => {
	it("groupId does not exist → undefined", () => {
		expect(updateGroupBounds({}, "missing")).toBeUndefined();
	});

	it("object whose type is not a group → undefined", () => {
		const objects = { r1: rect("r1", 0, 0, 100, 50) };
		expect(updateGroupBounds(objects, "r1")).toBeUndefined();
	});

	it("group with no children → keeps the previous frame (GroupState invariant, issue #35)", () => {
		// Resetting its frame to a zero-size box at the origin would break the
		// width/height > 0 invariant.
		const g = {
			...group("g1", []),
			cx: 10,
			cy: 20,
			width: 30,
			height: 40,
		} as unknown as GroupState;
		const objects = { g1: g as unknown as ObjectState };
		const result = updateGroupBounds(objects, "g1");
		expect(result).toBeDefined();
		expect(result?.cx).toBe(10);
		expect(result?.cy).toBe(20);
		expect(result?.width).toBe(30);
		expect(result?.height).toBe(40);
	});

	it("degenerate children (zero-height) → the axis is clamped to MIN_GROUP_DIMENSION (issue #35)", () => {
		const child = rect("r1", 50, 50, 100, 0);
		const g = group("g1", ["r1"]);
		const objects: Record<string, ObjectState> = {
			g1: g as unknown as ObjectState,
			r1: child,
		};
		const result = updateGroupBounds(objects, "g1");
		expect(result?.width).toBeCloseTo(100);
		expect(result?.height).toBe(MIN_GROUP_DIMENSION);
	});

	it("group with one child → computes cx/cy/width/height from the child's bounds", () => {
		const child = rect("r1", 100, 50, 40, 20);
		const g = group("g1", ["r1"]);
		const objects: Record<string, ObjectState> = {
			g1: g as unknown as ObjectState,
			r1: child,
		};
		const result = updateGroupBounds(objects, "g1");
		expect(result).toBeDefined();
		expect(result?.cx).toBeCloseTo(100);
		expect(result?.cy).toBeCloseTo(50);
		expect(result?.width).toBeCloseTo(40);
		expect(result?.height).toBeCloseTo(20);
	});

	it("a frame already holding the fitted numbers → the group object itself", () => {
		const child = rect("r1", 100, 50, 40, 20);
		const fitted = {
			...group("g1", ["r1"]),
			cx: 100,
			cy: 50,
			width: 40,
			height: 20,
		} as unknown as GroupState;
		const objects: Record<string, ObjectState> = {
			g1: fitted as unknown as ObjectState,
			r1: child,
		};
		expect(updateGroupBounds(objects, "g1")).toBe(fitted);
	});

	it("two children → returns bounds enclosing both", () => {
		const r1 = rect("r1", 50, 50, 40, 40);
		const r2 = rect("r2", 150, 150, 40, 40);
		const g = group("g1", ["r1", "r2"]);
		const objects: Record<string, ObjectState> = {
			g1: g as unknown as ObjectState,
			r1,
			r2,
		};
		const result = updateGroupBounds(objects, "g1");
		expect(result).toBeDefined();
		// AABB: left=30, top=30, right=170, bottom=170 → cx=100, cy=100, w=h=140
		expect(result?.cx).toBeCloseTo(100);
		expect(result?.cy).toBeCloseTo(100);
		expect(result?.width).toBeCloseTo(140);
		expect(result?.height).toBeCloseTo(140);
	});

	it("other properties of the existing group are preserved", () => {
		const child = rect("r1", 0, 0, 10, 10);
		const g = group("g1", ["r1"]);
		const gWithExtra = {
			...g,
			rotation: 45,
			customProp: "keep-me",
		} as unknown as GroupState;
		const objects: Record<string, ObjectState> = {
			g1: gWithExtra as unknown as ObjectState,
			r1: child,
		};
		const result = updateGroupBounds(objects, "g1");
		expect((result as unknown as { rotation: number }).rotation).toBe(45);
		expect((result as unknown as { customProp: string }).customProp).toBe(
			"keep-me",
		);
	});
});
