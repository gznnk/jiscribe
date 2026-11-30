import { FlowFeatures } from "@jiscribe/doc/model/objects/primitives/flow/FlowDoc";
import { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";
import { RectFeatures } from "@jiscribe/doc/model/objects/primitives/rect/RectDoc";
import { describe, expect, it } from "vitest";

import { isParentState } from "../parentState";

const group = { id: "g", type: "group", features: GroupFeatures, childIds: [] };
const flow = { id: "f", type: "flow", features: FlowFeatures, childIds: [] };

describe("isParentState", () => {
	it("accepts a group and a flow", () => {
		expect(isParentState(group)).toBe(true);
		expect(isParentState(flow)).toBe(true);
	});

	it("rejects a group or a flow carrying no features", () => {
		expect(isParentState({ id: "g", type: "group", childIds: [] })).toBe(false);
		expect(isParentState({ id: "f", type: "flow", childIds: [] })).toBe(false);
	});

	it("rejects a leaf and non-objects", () => {
		expect(
			isParentState({ id: "r", type: "rect", features: RectFeatures }),
		).toBe(false);
		expect(isParentState(null)).toBe(false);
	});
});
