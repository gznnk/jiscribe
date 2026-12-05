import { describe, it, expect } from "vitest";

import type { CanvasState } from "../../../../../../states/canvas/CanvasState";
import type { EllipseState } from "../../../../../../states/objects/primitives/ellipse/EllipseState";
import type { GroupState } from "../../../../../../states/objects/primitives/group/GroupState";
import type { RectState } from "../../../../../../states/objects/primitives/rect/RectState";
import { autoSelectParentGroups } from "../autoSelectParentGroups";

describe("autoSelectParentGroups", () => {
	// ─── (1) Descendant removal (enforcing the invariant) ────────────────────────────

	it("when a group and its children are mixed, removes the children and keeps only the group", () => {
		const state = {
			objects: {
				"group-1": {
					id: "group-1",
					type: "group",
					childIds: ["rect-1", "rect-2"],
				} as GroupState,
				"rect-1": {
					id: "rect-1",
					type: "rect",
					parentId: "group-1",
				} as RectState,
				"rect-2": {
					id: "rect-2",
					type: "rect",
					parentId: "group-1",
				} as RectState,
			},
		} as unknown as CanvasState;

		// When group-1 and its children rect-1, rect-2 are mixed, e.g. via range selection
		const result = autoSelectParentGroups(state, [
			"group-1",
			"rect-1",
			"rect-2",
		]);
		expect(result).toEqual(["group-1"]);
	});

	it("when multiple groups and their respective children are mixed, only each group remains", () => {
		const state = {
			objects: {
				"group-a": {
					id: "group-a",
					type: "group",
					childIds: ["rect-1", "rect-2"],
				} as GroupState,
				"group-b": {
					id: "group-b",
					type: "group",
					childIds: ["rect-3", "rect-4"],
				} as GroupState,
				"rect-1": {
					id: "rect-1",
					type: "rect",
					parentId: "group-a",
				} as RectState,
				"rect-2": {
					id: "rect-2",
					type: "rect",
					parentId: "group-a",
				} as RectState,
				"rect-3": {
					id: "rect-3",
					type: "rect",
					parentId: "group-b",
				} as RectState,
				"rect-4": {
					id: "rect-4",
					type: "rect",
					parentId: "group-b",
				} as RectState,
			},
		} as unknown as CanvasState;

		const result = autoSelectParentGroups(state, [
			"group-a",
			"group-b",
			"rect-1",
			"rect-2",
			"rect-3",
			"rect-4",
		]);
		expect(result).toHaveLength(2);
		expect(result).toContain("group-a");
		expect(result).toContain("group-b");
	});

	// ─── (2) Promotion (all children selected -> parent group) ──────────────────────

	it("should select parent group when all children are selected", () => {
		const state = {
			objects: {
				"group-1": {
					id: "group-1",
					type: "group",
					childIds: ["rect-1", "rect-2"],
				} as GroupState,
				"rect-1": {
					id: "rect-1",
					type: "rect",
					parentId: "group-1",
				} as RectState,
				"rect-2": {
					id: "rect-2",
					type: "rect",
					parentId: "group-1",
				} as RectState,
			},
		} as unknown as CanvasState;

		const result = autoSelectParentGroups(state, ["rect-1", "rect-2"]);

		expect(result).toEqual(["group-1"]);
	});

	it("should not select parent group when only some children are selected", () => {
		const state = {
			objects: {
				"group-1": {
					id: "group-1",
					type: "group",
					childIds: ["rect-1", "rect-2", "rect-3"],
				} as GroupState,
				"rect-1": {
					id: "rect-1",
					type: "rect",
					parentId: "group-1",
				} as RectState,
				"rect-2": {
					id: "rect-2",
					type: "rect",
					parentId: "group-1",
				} as RectState,
				"rect-3": {
					id: "rect-3",
					type: "rect",
					parentId: "group-1",
				} as RectState,
			},
		} as unknown as CanvasState;

		const result = autoSelectParentGroups(state, ["rect-1", "rect-2"]);

		expect(result).toEqual(["rect-1", "rect-2"]);
	});

	it("should handle nested groups correctly", () => {
		const state = {
			objects: {
				"group-1": {
					id: "group-1",
					type: "group",
					childIds: ["group-2", "rect-3"],
				} as GroupState,
				"group-2": {
					id: "group-2",
					type: "group",
					parentId: "group-1",
					childIds: ["rect-1", "rect-2"],
				} as GroupState,
				"rect-1": {
					id: "rect-1",
					type: "rect",
					parentId: "group-2",
				} as RectState,
				"rect-2": {
					id: "rect-2",
					type: "rect",
					parentId: "group-2",
				} as RectState,
				"rect-3": {
					id: "rect-3",
					type: "rect",
					parentId: "group-1",
				} as RectState,
			},
		} as unknown as CanvasState;

		// Select all children of group-2 and rect-3
		const result = autoSelectParentGroups(state, [
			"rect-1",
			"rect-2",
			"rect-3",
		]);

		// Should select group-1 only, not both group-1 and group-2
		expect(result).toEqual(["group-1"]);
	});

	it("should handle the issue: group with mixed nested group and non-grouped objects", () => {
		// This reproduces the bug with group-2 structure:
		// group-2
		//   ├─ rect-in-group-2
		//   ├─ ellipse-in-group-2
		//   ├─ nested-group-in-group-2
		//   │   ├─ rect-in-nested-group-2
		//   │   └─ ellipse-in-nested-group-2
		//   └─ rect-in-group-2-b

		const state = {
			objects: {
				"group-2": {
					id: "group-2",
					type: "group",
					childIds: [
						"rect-in-group-2",
						"ellipse-in-group-2",
						"nested-group-in-group-2",
						"rect-in-group-2-b",
					],
				} as GroupState,
				"rect-in-group-2": {
					id: "rect-in-group-2",
					type: "rect",
					parentId: "group-2",
				} as RectState,
				"ellipse-in-group-2": {
					id: "ellipse-in-group-2",
					type: "ellipse",
					parentId: "group-2",
				} as EllipseState,
				"nested-group-in-group-2": {
					id: "nested-group-in-group-2",
					type: "group",
					parentId: "group-2",
					childIds: ["rect-in-nested-group-2", "ellipse-in-nested-group-2"],
				} as GroupState,
				"rect-in-nested-group-2": {
					id: "rect-in-nested-group-2",
					type: "rect",
					parentId: "nested-group-in-group-2",
				} as RectState,
				"ellipse-in-nested-group-2": {
					id: "ellipse-in-nested-group-2",
					type: "ellipse",
					parentId: "nested-group-in-group-2",
				} as EllipseState,
				"rect-in-group-2-b": {
					id: "rect-in-group-2-b",
					type: "rect",
					parentId: "group-2",
				} as RectState,
			},
		} as unknown as CanvasState;

		// When range selecting all visible objects in group-2
		// collectIdsInArea returns ALL objects within the area, including nested children
		const result = autoSelectParentGroups(state, [
			"rect-in-group-2",
			"ellipse-in-group-2",
			"nested-group-in-group-2",
			"rect-in-nested-group-2", // This is also selected by range selection!
			"ellipse-in-nested-group-2", // This is also selected by range selection!
			"rect-in-group-2-b",
		]);

		// Expected: only group-2 should be selected
		// Bug: both group-2 and nested-group-in-group-2 are selected
		expect(result).toEqual(["group-2"]);
		expect(result).not.toContain("nested-group-in-group-2");
	});

	it("should handle three-level nested groups", () => {
		const state = {
			objects: {
				"group-1": {
					id: "group-1",
					type: "group",
					childIds: ["group-2", "rect-4"],
				} as GroupState,
				"group-2": {
					id: "group-2",
					type: "group",
					parentId: "group-1",
					childIds: ["group-3", "rect-3"],
				} as GroupState,
				"group-3": {
					id: "group-3",
					type: "group",
					parentId: "group-2",
					childIds: ["rect-1", "rect-2"],
				} as GroupState,
				"rect-1": {
					id: "rect-1",
					type: "rect",
					parentId: "group-3",
				} as RectState,
				"rect-2": {
					id: "rect-2",
					type: "rect",
					parentId: "group-3",
				} as RectState,
				"rect-3": {
					id: "rect-3",
					type: "rect",
					parentId: "group-2",
				} as RectState,
				"rect-4": {
					id: "rect-4",
					type: "rect",
					parentId: "group-1",
				} as RectState,
			},
		} as unknown as CanvasState;

		const result = autoSelectParentGroups(state, [
			"rect-1",
			"rect-2",
			"rect-3",
			"rect-4",
		]);

		// Should select only group-1, not group-2 or group-3
		expect(result).toEqual(["group-1"]);
	});

	it("should handle order independence: multiple groups with children selected simultaneously", () => {
		// This tests if the order of processing parentCandidates affects the result
		// Structure:
		// group-A           group-B
		//   ├─ rect-a1        ├─ rect-b1
		//   └─ rect-a2        └─ rect-b2
		//
		// If we select all rects, both groups should be selected regardless of processing order

		const state = {
			objects: {
				"group-A": {
					id: "group-A",
					type: "group",
					childIds: ["rect-a1", "rect-a2"],
				} as GroupState,
				"group-B": {
					id: "group-B",
					type: "group",
					childIds: ["rect-b1", "rect-b2"],
				} as GroupState,
				"rect-a1": {
					id: "rect-a1",
					type: "rect",
					parentId: "group-A",
				} as RectState,
				"rect-a2": {
					id: "rect-a2",
					type: "rect",
					parentId: "group-A",
				} as RectState,
				"rect-b1": {
					id: "rect-b1",
					type: "rect",
					parentId: "group-B",
				} as RectState,
				"rect-b2": {
					id: "rect-b2",
					type: "rect",
					parentId: "group-B",
				} as RectState,
			},
		} as unknown as CanvasState;

		const result = autoSelectParentGroups(state, [
			"rect-a1",
			"rect-a2",
			"rect-b1",
			"rect-b2",
		]);

		// Both groups should be selected
		expect(result).toHaveLength(2);
		expect(result).toContain("group-A");
		expect(result).toContain("group-B");
		expect(result).not.toContain("rect-a1");
		expect(result).not.toContain("rect-a2");
		expect(result).not.toContain("rect-b1");
		expect(result).not.toContain("rect-b2");
	});

	it("should handle complex scenario: sibling groups at different nesting levels", () => {
		// Structure:
		// root
		//   ├─ group-1
		//   │   ├─ group-1-1
		//   │   │   ├─ rect-1-1-1
		//   │   │   └─ rect-1-1-2
		//   │   └─ rect-1-2
		//   └─ group-2
		//       ├─ rect-2-1
		//       └─ rect-2-2
		//
		// When all leaf rects are selected, we expect ["group-1", "group-2"]
		// Not ["root"] because they are separate groups

		const state = {
			objects: {
				"group-1": {
					id: "group-1",
					type: "group",
					childIds: ["group-1-1", "rect-1-2"],
				} as GroupState,
				"group-1-1": {
					id: "group-1-1",
					type: "group",
					parentId: "group-1",
					childIds: ["rect-1-1-1", "rect-1-1-2"],
				} as GroupState,
				"rect-1-1-1": {
					id: "rect-1-1-1",
					type: "rect",
					parentId: "group-1-1",
				} as RectState,
				"rect-1-1-2": {
					id: "rect-1-1-2",
					type: "rect",
					parentId: "group-1-1",
				} as RectState,
				"rect-1-2": {
					id: "rect-1-2",
					type: "rect",
					parentId: "group-1",
				} as RectState,
				"group-2": {
					id: "group-2",
					type: "group",
					childIds: ["rect-2-1", "rect-2-2"],
				} as GroupState,
				"rect-2-1": {
					id: "rect-2-1",
					type: "rect",
					parentId: "group-2",
				} as RectState,
				"rect-2-2": {
					id: "rect-2-2",
					type: "rect",
					parentId: "group-2",
				} as RectState,
			},
		} as unknown as CanvasState;

		const result = autoSelectParentGroups(state, [
			"rect-1-1-1",
			"rect-1-1-2",
			"rect-1-2",
			"rect-2-1",
			"rect-2-2",
		]);

		// Should select both top-level groups
		expect(result).toHaveLength(2);
		expect(result).toContain("group-1");
		expect(result).toContain("group-2");
		expect(result).not.toContain("group-1-1");
	});

	// ─── (4) Edge cases and defensive input ──────────────────────────────

	it("returns an empty array for empty input", () => {
		const state = { objects: {} } as unknown as CanvasState;
		expect(autoSelectParentGroups(state, [])).toEqual([]);
	});

	it("returns a single object with no parent as-is", () => {
		const state = {
			objects: {
				"rect-solo": {
					id: "rect-solo",
					type: "rect",
				} as RectState,
			},
		} as unknown as CanvasState;

		expect(autoSelectParentGroups(state, ["rect-solo"])).toEqual(["rect-solo"]);
	});

	it("stops promotion at an intermediate level (does not promote the upper group if its siblings are unselected)", () => {
		// group-1
		//   ├─ group-2
		//   │   ├─ rect-a
		//   │   └─ rect-b
		//   └─ rect-top   <- this one is not selected
		const state = {
			objects: {
				"group-1": {
					id: "group-1",
					type: "group",
					childIds: ["group-2", "rect-top"],
				} as GroupState,
				"group-2": {
					id: "group-2",
					type: "group",
					parentId: "group-1",
					childIds: ["rect-a", "rect-b"],
				} as GroupState,
				"rect-a": {
					id: "rect-a",
					type: "rect",
					parentId: "group-2",
				} as RectState,
				"rect-b": {
					id: "rect-b",
					type: "rect",
					parentId: "group-2",
				} as RectState,
				"rect-top": {
					id: "rect-top",
					type: "rect",
					parentId: "group-1",
				} as RectState,
			},
		} as unknown as CanvasState;

		// All children of group-2 are selected, but group-1's sibling rect-top is not.
		const result = autoSelectParentGroups(state, ["rect-a", "rect-b"]);

		// Promotion stops at group-2 and does not propagate to group-1.
		expect(result).toEqual(["group-2"]);
		expect(result).not.toContain("group-1");
	});

	it("an empty group (no childIds) is not a target for auto-selection", () => {
		// Inconsistent data where the child is not listed in the parent's childIds. empty-group has
		// no children, so "all children selected" never holds and it must not be promoted.
		const state = {
			objects: {
				"empty-group": {
					id: "empty-group",
					type: "group",
					childIds: [] as string[],
				} as GroupState,
				"rect-1": {
					id: "rect-1",
					type: "rect",
					parentId: "empty-group",
				} as RectState,
			},
		} as unknown as CanvasState;

		const result = autoSelectParentGroups(state, ["rect-1"]);

		expect(result).toEqual(["rect-1"]);
		expect(result).not.toContain("empty-group");
	});

	it("returns as-is without crashing even if a selected ID does not exist in objects", () => {
		const state = { objects: {} } as unknown as CanvasState;
		expect(autoSelectParentGroups(state, ["ghost"])).toEqual(["ghost"]);
	});

	it("returns as-is without promoting even if parentId points to a non-existent group", () => {
		// rect-1's parent missing-group does not exist in objects (a dangling reference).
		const state = {
			objects: {
				"rect-1": {
					id: "rect-1",
					type: "rect",
					parentId: "missing-group",
				} as RectState,
			},
		} as unknown as CanvasState;

		const result = autoSelectParentGroups(state, ["rect-1"]);

		expect(result).toEqual(["rect-1"]);
		expect(result).not.toContain("missing-group");
	});

	// ─── (5) Parents other than groups ──────────────────────────────

	describe("a flow", () => {
		// flow f stacks the texts a, b and the figure g of m1, m2; flow solo stacks only
		const state = {
			objects: {
				f: { id: "f", type: "flow", childIds: ["a", "b", "g"] },
				a: { id: "a", type: "text", parentId: "f" },
				b: { id: "b", type: "text", parentId: "f" },
				g: { id: "g", type: "figure", parentId: "f", childIds: ["m1", "m2"] },
				m1: { id: "m1", type: "rect", parentId: "g" },
				m2: { id: "m2", type: "rect", parentId: "g" },
				solo: { id: "solo", type: "flow", childIds: ["only"] },
				only: { id: "only", type: "text", parentId: "solo" },
			},
		} as unknown as CanvasState;

		it("is selected in place of all its children", () => {
			expect(autoSelectParentGroups(state, ["a", "b", "g"])).toEqual(["f"]);
		});

		it("is selected once a figure in it folds and completes its children", () => {
			expect(autoSelectParentGroups(state, ["a", "b", "m1", "m2"])).toEqual([
				"f",
			]);
		});

		it("keeps its children when only some are selected", () => {
			expect(autoSelectParentGroups(state, ["a", "b"])).toEqual(["a", "b"]);
		});

		it("does not take the place of its only child", () => {
			expect(autoSelectParentGroups(state, ["only"])).toEqual(["only"]);
		});
	});
});
