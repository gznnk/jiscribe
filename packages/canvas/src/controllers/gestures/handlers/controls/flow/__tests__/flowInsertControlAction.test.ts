import { describe, expect, it } from "vitest";

import {
	flowInsertControlAction,
	parseFlowInsertControlAction,
} from "../flowInsertControlAction";

describe("flowInsertControlAction", () => {
	it("reads back the index it wrote", () => {
		expect(flowInsertControlAction(3)).toBe("flow-insert:3");
		expect(parseFlowInsertControlAction(flowInsertControlAction(0))).toBe(0);
		expect(parseFlowInsertControlAction(flowInsertControlAction(12))).toBe(12);
	});

	it("gives null for any other action and for an index that is no whole number of 0 or more", () => {
		expect(parseFlowInsertControlAction(undefined)).toBeNull();
		expect(parseFlowInsertControlAction("vertex-insert:1")).toBeNull();
		expect(parseFlowInsertControlAction("flow-insert:")).toBeNull();
		expect(parseFlowInsertControlAction("flow-insert:-1")).toBeNull();
		expect(parseFlowInsertControlAction("flow-insert:1.5")).toBeNull();
		expect(parseFlowInsertControlAction("flow-insert:text")).toBeNull();
	});
});
