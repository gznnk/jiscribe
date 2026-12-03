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
	it("walks every group above a nested id, drawing the id alone", () => {
		const scope = buildIsolatedRenderScope(["a"], objects);
		expect(sorted(scope.walkedIds)).toEqual(["a", "inner", "outer"]);
		expect(sorted(scope.drawnIds)).toEqual(["a"]);
	});

	it("walks a parent without drawing it when only its child is given", () => {
		const scope = buildIsolatedRenderScope(["c"], objects);
		expect(sorted(scope.walkedIds)).toEqual(["c", "paper"]);
		expect(sorted(scope.drawnIds)).toEqual(["c"]);
	});

	it("draws a parent that is among the ids itself", () => {
		const scope = buildIsolatedRenderScope(["paper", "c"], objects);
		expect(sorted(scope.walkedIds)).toEqual(["c", "paper"]);
		expect(sorted(scope.drawnIds)).toEqual(["c", "paper"]);
	});

	it("adds nothing for a root-level id", () => {
		const scope = buildIsolatedRenderScope(["b"], objects);
		expect([...scope.walkedIds]).toEqual(["b"]);
		expect([...scope.drawnIds]).toEqual(["b"]);
	});

	it("keeps a missing id in both sets, adding no parent", () => {
		const scope = buildIsolatedRenderScope(["missing"], objects);
		expect([...scope.walkedIds]).toEqual(["missing"]);
		expect([...scope.drawnIds]).toEqual(["missing"]);
	});
});
