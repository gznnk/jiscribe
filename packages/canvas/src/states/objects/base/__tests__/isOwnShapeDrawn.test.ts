import { describe, expect, it } from "vitest";

import { isOwnShapeDrawn } from "../isOwnShapeDrawn";
import type { ObjectState } from "../ObjectState";
import { createPaperState } from "./support/paperParent";

const paper = createPaperState("p", { cx: 0, cy: 0, width: 1, height: 1 }, [
	"r",
]);
const rect: ObjectState = { id: "r", type: "rect" };
const group = {
	id: "g",
	type: "group",
	childIds: ["r"],
} as unknown as ObjectState;

describe("isOwnShapeDrawn", () => {
	it("draws every object with a shape of its own when no drawn set is given", () => {
		expect(isOwnShapeDrawn("p", paper, undefined)).toBe(true);
		expect(isOwnShapeDrawn("r", rect, undefined)).toBe(true);
	});

	it("draws an object with a shape of its own only when the drawn set holds it", () => {
		const drawnObjectIds = new Set(["r"]);
		expect(isOwnShapeDrawn("r", rect, drawnObjectIds)).toBe(true);
		expect(isOwnShapeDrawn("p", paper, drawnObjectIds)).toBe(false);
		expect(isOwnShapeDrawn("r", rect, new Set())).toBe(false);
	});

	it("never draws a group, even when the drawn set holds it", () => {
		expect(isOwnShapeDrawn("g", group, undefined)).toBe(false);
		expect(isOwnShapeDrawn("g", group, new Set(["g"]))).toBe(false);
	});
});
