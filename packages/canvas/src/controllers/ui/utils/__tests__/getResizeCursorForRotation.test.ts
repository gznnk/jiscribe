import { describe, expect, it } from "vitest";

import { getResizeCursorForRotation } from "../getResizeCursorForRotation";

describe("getResizeCursorForRotation", () => {
	describe("rotation alone (offset=0, the right-center handle)", () => {
		it.each([
			[0, "ew-resize"],
			[45, "nwse-resize"],
			[90, "ns-resize"],
			[135, "nesw-resize"],
			[180, "ew-resize"],
			[225, "nwse-resize"],
			[270, "ns-resize"],
			[315, "nesw-resize"],
		])("rotation=%i -> %s", (rotation, expected) => {
			expect(getResizeCursorForRotation(0, rotation)).toBe(expected);
		});
	});

	describe("opposite handles share a cursor", () => {
		it("left and right edges -> ew-resize", () => {
			expect(getResizeCursorForRotation(0, 0)).toBe("ew-resize");
			expect(getResizeCursorForRotation(180, 0)).toBe("ew-resize");
		});

		it("top and bottom edges -> ns-resize", () => {
			expect(getResizeCursorForRotation(-90, 0)).toBe("ns-resize");
			expect(getResizeCursorForRotation(90, 0)).toBe("ns-resize");
		});

		it("top-left and bottom-right corners -> nwse-resize", () => {
			expect(getResizeCursorForRotation(225, 0)).toBe("nwse-resize");
			expect(getResizeCursorForRotation(45, 0)).toBe("nwse-resize");
		});

		it("top-right and bottom-left corners -> nesw-resize", () => {
			expect(getResizeCursorForRotation(-45, 0)).toBe("nesw-resize");
			expect(getResizeCursorForRotation(135, 0)).toBe("nesw-resize");
		});
	});

	describe("offset combined with rotation", () => {
		it("offset=90 rotation=90 -> 180 -> ew-resize", () => {
			expect(getResizeCursorForRotation(90, 90)).toBe("ew-resize");
		});
	});

	describe("flips mirror the local direction", () => {
		it("offset=45 scaleX=-1 -> 180-45=135 -> nesw-resize", () => {
			expect(getResizeCursorForRotation(45, 0, -1, 1)).toBe("nesw-resize");
		});

		it("offset=45 scaleY=-1 -> -45 -> nesw-resize", () => {
			expect(getResizeCursorForRotation(45, 0, 1, -1)).toBe("nesw-resize");
		});

		it("offset=45 both flipped -> 180-45=135, then -135 -> nwse-resize", () => {
			expect(getResizeCursorForRotation(45, 0, -1, -1)).toBe("nwse-resize");
		});

		it("the flip is applied before the rotation: offset=0 scaleX=-1 rotation=45 -> 180+45 -> nwse-resize", () => {
			// Flipping after the rotation would give 180-45 = 135 -> nesw-resize.
			expect(getResizeCursorForRotation(0, 45, -1, 1)).toBe("nwse-resize");
		});
	});

	describe("boundary values (around 22.5 degrees)", () => {
		it("rotation=22 -> ew-resize (below 22.5)", () => {
			expect(getResizeCursorForRotation(0, 22)).toBe("ew-resize");
		});

		it("rotation=23 -> nwse-resize (22.5 or above)", () => {
			expect(getResizeCursorForRotation(0, 23)).toBe("nwse-resize");
		});

		it("rotation=337 -> nesw-resize (below 337.5)", () => {
			expect(getResizeCursorForRotation(0, 337)).toBe("nesw-resize");
		});

		it("rotation=338 -> ew-resize (337.5 or above)", () => {
			expect(getResizeCursorForRotation(0, 338)).toBe("ew-resize");
		});
	});

	describe("rotation outside 0-360", () => {
		it("rotation=-45 -> nesw-resize (equivalent to 315 degrees)", () => {
			expect(getResizeCursorForRotation(0, -45)).toBe("nesw-resize");
		});

		it("rotation=405 -> nwse-resize (equivalent to 45 degrees)", () => {
			expect(getResizeCursorForRotation(0, 405)).toBe("nwse-resize");
		});
	});
});
