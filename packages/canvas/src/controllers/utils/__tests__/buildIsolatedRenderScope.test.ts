import { describe, expect, it } from "vitest";

import { createPaperState } from "../../../states/objects/base/__tests__/support/paperParent";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { buildIsolatedRenderScope } from "../buildIsolatedRenderScope";

const objects = {
	outer: { id: "outer", type: "group", childIds: ["inner"] },
	inner: { id: "inner", type: "group", parentId: "outer", childIds: ["a"] },
	a: { id: "a", type: "rect", parentId: "inner" },
	b: { id: "b", type: "rect" },
	paper: createPaperState("paper", { cx: 0, cy: 0, width: 100, height: 100 }, [
		"c",
	]),
	c: { id: "c", type: "rect", parentId: "paper" },
} as unknown as Record<string, ObjectState>;

const sorted = (ids: ReadonlySet<string>): string[] => [...ids].sort();

describe("buildIsolatedRenderScope", () => {
	it("lets every group above a nested id through, passing each through", () => {
		const scope = buildIsolatedRenderScope(["a"], objects);
		expect(sorted(scope.renderedIds)).toEqual(["a", "inner", "outer"]);
		expect(sorted(scope.passedThroughIds)).toEqual(["inner", "outer"]);
	});

	it("passes a parent through when only its child is drawn", () => {
		const scope = buildIsolatedRenderScope(["c"], objects);
		expect(sorted(scope.renderedIds)).toEqual(["c", "paper"]);
		expect(sorted(scope.passedThroughIds)).toEqual(["paper"]);
	});

	it("draws a parent that is among the ids itself", () => {
		const scope = buildIsolatedRenderScope(["paper", "c"], objects);
		expect(sorted(scope.renderedIds)).toEqual(["c", "paper"]);
		expect(sorted(scope.passedThroughIds)).toEqual([]);
	});

	it("adds nothing for a root-level id", () => {
		const scope = buildIsolatedRenderScope(["b"], objects);
		expect([...scope.renderedIds]).toEqual(["b"]);
		expect(scope.passedThroughIds.size).toBe(0);
	});

	it("keeps a missing id as it is", () => {
		expect([
			...buildIsolatedRenderScope(["missing"], objects).renderedIds,
		]).toEqual(["missing"]);
	});
});
