import { FlowFeatures } from "@jiscribe/doc/model/objects/primitives/flow/FlowDoc";
import { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";
import { describe, expect, it } from "vitest";

import { isFlowState } from "../FlowState";

describe("isFlowState", () => {
	it("accepts when its features stack children and it has a childIds array", () => {
		expect(
			isFlowState({ type: "flow", features: FlowFeatures, childIds: [] }),
		).toBe(true);
	});

	it("rejects when type is not flow", () => {
		expect(
			isFlowState({ type: "group", features: GroupFeatures, childIds: [] }),
		).toBe(false);
	});

	it("rejects a flow carrying no features", () => {
		expect(isFlowState({ type: "flow", childIds: [] })).toBe(false);
	});

	it("rejects when childIds is missing", () => {
		expect(isFlowState({ type: "flow", features: FlowFeatures })).toBe(false);
	});
});
