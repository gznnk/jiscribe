import { describe, expect, it } from "vitest";

import type { DragStartSnapshot } from "../../../../../CanvasTypes";
import { clampDragAcrossFlow } from "../clampDragAcrossFlow";

/** A flow from x 0 to 300 (padding 20) holding `narrow` (x 100..140) and `wide` (x 20..320). */
const snapshot = {
	objects: {
		f: { id: "f", type: "flow", childIds: ["narrow", "wide"], padding: 20 },
		narrow: { id: "narrow", type: "rect", parentId: "f" },
		wide: { id: "wide", type: "rect", parentId: "f" },
		loose: { id: "loose", type: "rect" },
	},
	bboxes: {
		f: { left: 0, right: 300, top: 0, bottom: 200 },
		narrow: { left: 100, right: 140, top: 20, bottom: 60 },
		wide: { left: 20, right: 320, top: 80, bottom: 120 },
		loose: { left: 400, right: 440, top: 0, bottom: 40 },
	},
} as unknown as DragStartSnapshot;

describe("clampDragAcrossFlow", () => {
	it("keeps a distance that leaves the child inside the padding", () => {
		expect(clampDragAcrossFlow(-30, "narrow", snapshot)).toBe(-30);
		expect(clampDragAcrossFlow(140, "narrow", snapshot)).toBe(140);
	});

	it("holds the child at the inner edges", () => {
		expect(clampDragAcrossFlow(-500, "narrow", snapshot)).toBe(-80);
		expect(clampDragAcrossFlow(500, "narrow", snapshot)).toBe(140);
	});

	it("pins a child wider than the room inside to its left side", () => {
		expect(clampDragAcrossFlow(50, "wide", snapshot)).toBe(0);
		expect(clampDragAcrossFlow(-50, "wide", snapshot)).toBe(0);
	});

	it("passes the distance through for an object in no flow", () => {
		expect(clampDragAcrossFlow(500, "loose", snapshot)).toBe(500);
	});
});
