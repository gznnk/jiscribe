import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { getEnclosingGroups } from "../getEnclosingGroups";

const makeState = (objects: Record<string, unknown>): CanvasControllerState =>
	({ objects }) as unknown as CanvasControllerState;

describe("getEnclosingGroups", () => {
	it("lists the groups above an object, outermost first", () => {
		const state = makeState({
			outer: { type: "group", childIds: ["inner"] },
			inner: { type: "group", childIds: ["r1"], parentId: "outer" },
			r1: { type: "rect", parentId: "inner" },
		});
		expect(getEnclosingGroups(state, "r1")).toEqual(["outer", "inner"]);
	});

	it("is empty for a child of a parent that is not a group", () => {
		const state = makeState({
			paper: { type: "paper", childIds: ["r1"] },
			r1: { type: "rect", parentId: "paper" },
		});
		expect(getEnclosingGroups(state, "r1")).toEqual([]);
	});

	it("stops below the first parent that is not a group", () => {
		const state = makeState({
			paper: { type: "paper", childIds: ["g1"] },
			g1: { type: "group", childIds: ["r1"], parentId: "paper" },
			r1: { type: "rect", parentId: "g1" },
		});
		expect(getEnclosingGroups(state, "r1")).toEqual(["g1"]);
	});

	it("is empty at the root and for an id naming nothing", () => {
		const state = makeState({ r1: { type: "rect" } });
		expect(getEnclosingGroups(state, "r1")).toEqual([]);
		expect(getEnclosingGroups(state, "missing")).toEqual([]);
	});
});
