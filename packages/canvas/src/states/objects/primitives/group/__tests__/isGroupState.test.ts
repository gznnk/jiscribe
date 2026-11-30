import { FlowFeatures } from "@jiscribe/doc/model/objects/primitives/flow/FlowDoc";
import { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";
import { describe, expect, it } from "vitest";

import { isGroupState } from "../GroupState";

describe("isGroupState", () => {
	it("accepts when its features hold children freely and it has a childIds array", () => {
		expect(
			isGroupState({ type: "group", features: GroupFeatures, childIds: [] }),
		).toBe(true);
		expect(
			isGroupState({
				type: "group",
				features: GroupFeatures,
				childIds: ["a", "b"],
			}),
		).toBe(true);
	});

	it("rejects when type is not group", () => {
		expect(isGroupState({ type: "rect", childIds: [] })).toBe(false);
		expect(
			isGroupState({ type: "flow", features: FlowFeatures, childIds: [] }),
		).toBe(false);
	});

	it("rejects a group carrying no features", () => {
		expect(isGroupState({ type: "group", childIds: [] })).toBe(false);
	});

	it("rejects when childIds is missing or not an array", () => {
		expect(isGroupState({ type: "group", features: GroupFeatures })).toBe(
			false,
		);
		expect(
			isGroupState({ type: "group", features: GroupFeatures, childIds: "a" }),
		).toBe(false);
	});

	it("rejects non-objects", () => {
		expect(isGroupState(null)).toBe(false);
		expect(isGroupState(undefined)).toBe(false);
		expect(isGroupState("group")).toBe(false);
	});
});
