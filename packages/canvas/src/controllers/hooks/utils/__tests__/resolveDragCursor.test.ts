import { describe, expect, it } from "vitest";

import { resolveDragCursor } from "../resolveDragCursor";

describe("resolveDragCursor", () => {
	it("locks nothing while no drag is open", () => {
		expect(resolveDragCursor(null, "ew-resize")).toBeNull();
	});

	it("locks nothing for an inert drag or a menu control", () => {
		expect(resolveDragCursor("inert", "grab")).toBeNull();
		expect(resolveDragCursor("menu", "pointer")).toBeNull();
	});

	it("keeps the pressed cursor for a drag on content", () => {
		expect(resolveDragCursor("transform", "ew-resize")).toBe("ew-resize");
		expect(resolveDragCursor("connector", "crosshair")).toBe("crosshair");
		expect(resolveDragCursor("selectionControl", "ns-resize")).toBe(
			"ns-resize",
		);
	});

	it("turns a pressed grab into grabbing", () => {
		expect(resolveDragCursor("move", "grab")).toBe("grabbing");
		expect(resolveDragCursor("transform", "grab")).toBe("grabbing");
		expect(resolveDragCursor("stencil", "grab")).toBe("grabbing");
	});

	it("shows grabbing for a pan whatever was pressed", () => {
		expect(resolveDragCursor("pan", "auto")).toBe("grabbing");
		expect(resolveDragCursor("pan", "pointer")).toBe("grabbing");
	});

	it("holds an unset pressed cursor as default", () => {
		expect(resolveDragCursor("marquee", "auto")).toBe("default");
		expect(resolveDragCursor("marquee", "")).toBe("default");
	});

	it("locks nothing but a pan when no press was seen", () => {
		expect(resolveDragCursor("move", null)).toBeNull();
		expect(resolveDragCursor("pan", null)).toBe("grabbing");
	});
});
