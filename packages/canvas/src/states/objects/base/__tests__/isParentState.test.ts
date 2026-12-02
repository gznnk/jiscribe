import { describe, expect, it } from "vitest";

import { isParentState } from "../ParentState";

describe("isParentState", () => {
	it("accepts a group holding children", () => {
		expect(isParentState({ id: "g1", type: "group", childIds: ["r1"] })).toBe(
			true,
		);
	});

	it("accepts a childIds array on any type, the type name not being read", () => {
		expect(isParentState({ id: "c1", type: "column", childIds: [] })).toBe(
			true,
		);
	});

	it("rejects a state with no childIds", () => {
		expect(isParentState({ id: "r1", type: "rect" })).toBe(false);
	});

	it("rejects a childIds that is not an array", () => {
		expect(isParentState({ id: "g1", type: "group", childIds: "r1" })).toBe(
			false,
		);
	});

	it("rejects what is not an object", () => {
		expect(isParentState(undefined)).toBe(false);
		expect(isParentState(null)).toBe(false);
		expect(isParentState("childIds")).toBe(false);
	});
});
