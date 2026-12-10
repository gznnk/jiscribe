import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../base/ObjectState";
import { isVertexShapedState } from "../isVertexShapedState";

const stateOf = (fields: Record<string, unknown>): ObjectState =>
	({ id: "s1", ...fields }) as ObjectState;

describe("isVertexShapedState", () => {
	it.each(["polygon", "polyline"])("accepts a %s holding points", (type) => {
		expect(
			isVertexShapedState(stateOf({ type, points: [{ x: 0, y: 0 }] })),
		).toBe(true);
	});

	it("rejects a connector, whose points are waypoints between its endpoints", () => {
		expect(
			isVertexShapedState(
				stateOf({ type: "connector", points: [], source: {}, target: {} }),
			),
		).toBe(false);
	});

	it("rejects a polygon type name whose state holds no points array", () => {
		expect(isVertexShapedState(stateOf({ type: "polygon" }))).toBe(false);
		expect(
			isVertexShapedState(stateOf({ type: "polyline", points: "0,0" })),
		).toBe(false);
	});

	it("rejects a frame shape", () => {
		expect(
			isVertexShapedState(
				stateOf({ type: "rect", cx: 0, cy: 0, width: 10, height: 10 }),
			),
		).toBe(false);
	});
});
