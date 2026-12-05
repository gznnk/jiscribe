import { describe, it, expect } from "vitest";

import { createPaperState } from "../../../../states/objects/base/__tests__/support/paperParent";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { Mods } from "../../../gestures/registry/ObjectBehaviorTypes";
import { selectionOf } from "../../__tests__/support/selectionOf";
import { determineClickSelection } from "../determineClickSelection";

const rectObj = (id: string, parentId?: string): ObjectState =>
	({ id, type: "rect", parentId }) as unknown as ObjectState;

const groupObj = (
	id: string,
	childIds: string[],
	parentId?: string,
): ObjectState =>
	({ id, type: "group", childIds, parentId }) as unknown as ObjectState;

const makeState = (
	selectedIds: string[],
	objects: Record<string, ObjectState>,
): CanvasControllerState =>
	({
		mode: { kind: "normal" },
		selection: selectionOf(selectedIds),
		objects,
	}) as unknown as CanvasControllerState;

const noMods: Mods = { ctrl: false, meta: false, shift: false, alt: false };
const ctrlMods: Mods = { ctrl: true, meta: false, shift: false, alt: false };
const metaMods: Mods = { ctrl: false, meta: true, shift: false, alt: false };
const shiftMods: Mods = { ctrl: false, meta: false, shift: true, alt: false };

// Shared object set
// root-rect: a root-level rectangle
// group1: a group containing rect1, rect2
// group2: a nested group containing group1
const baseObjects = {
	"root-rect": rectObj("root-rect"),
	group1: groupObj("group1", ["rect1", "rect2"]),
	rect1: rectObj("rect1", "group1"),
	rect2: rectObj("rect2", "group1"),
	group2: groupObj("group2", ["group1"]),
};

const nestedObjects = {
	...baseObjects,
	group1: groupObj("group1", ["rect1", "rect2"], "group2"),
};

describe("determineClickSelection", () => {
	describe("root-level objects (non-group)", () => {
		it("returns [id] when unselected", () => {
			const state = makeState([], baseObjects);
			const result = determineClickSelection(
				rectObj("root-rect"),
				state,
				noMods,
			);
			expect(result).toEqual(["root-rect"]);
		});

		it("returns null when already selected and without Ctrl (no change)", () => {
			const state = makeState(["root-rect"], baseObjects);
			const result = determineClickSelection(
				rectObj("root-rect"),
				state,
				noMods,
			);
			expect(result).toBeNull();
		});

		it("returns a deselection ([]) when already selected and with Ctrl", () => {
			const state = makeState(["root-rect"], baseObjects);
			const result = determineClickSelection(
				rectObj("root-rect"),
				state,
				ctrlMods,
			);
			expect(result).toEqual([]);
		});

		it("adds to selection when unselected, with Ctrl, and other items are selected", () => {
			const state = makeState(["root-rect"], {
				"root-rect": rectObj("root-rect"),
				"other-rect": rectObj("other-rect"),
			});
			const result = determineClickSelection(
				rectObj("other-rect"),
				state,
				ctrlMods,
			);
			expect(result).not.toBeNull();
			expect(result).toContain("root-rect");
			expect(result).toContain("other-rect");
		});
	});

	describe("objects inside a group", () => {
		it("ancestor unselected, nothing else selected -> selects the topmost group", () => {
			const state = makeState([], nestedObjects);
			const result = determineClickSelection(
				rectObj("rect1", "group1"),
				state,
				noMods,
			);
			expect(result).toEqual(["group2"]);
		});

		it("immediate parent group selected, child unselected -> selects the child", () => {
			const state = makeState(["group1"], baseObjects);
			const result = determineClickSelection(
				rectObj("rect1", "group1"),
				state,
				noMods,
			);
			expect(result).toEqual(["rect1"]);
		});

		it("immediate parent group selected, child already selected -> null (no change)", () => {
			const state = makeState(["group1", "rect1"], baseObjects);
			const result = determineClickSelection(
				rectObj("rect1", "group1"),
				state,
				noMods,
			);
			expect(result).toBeNull();
		});

		it("selects itself at the same level when a sibling is already selected", () => {
			const state = makeState(["rect1"], baseObjects);
			const result = determineClickSelection(
				rectObj("rect2", "group1"),
				state,
				noMods,
			);
			expect(result).not.toBeNull();
			expect(result).toContain("rect2");
		});
	});

	describe("common ancestor (via hasSelectedDescendants)", () => {
		// group-top
		//   ├ group-a ─ rect-a
		//   └ group-b ─ rect-b
		// Clicking rect-a while rect-b is selected: since another subtree of the common
		// ancestor group-top has a selected item, align to group-a at the same level as rect-a.
		const commonAncestorObjects: Record<string, ObjectState> = {
			"group-top": groupObj("group-top", ["group-a", "group-b"]),
			"group-a": groupObj("group-a", ["rect-a"], "group-top"),
			"group-b": groupObj("group-b", ["rect-b"], "group-top"),
			"rect-a": rectObj("rect-a", "group-a"),
			"rect-b": rectObj("rect-b", "group-b"),
		};

		it("selects one level below the common ancestor when a descendant of another subtree is selected", () => {
			const state = makeState(["rect-b"], commonAncestorObjects);
			const result = determineClickSelection(
				rectObj("rect-a", "group-a"),
				state,
				noMods,
			);
			expect(result).toEqual(["group-a"]);
		});

		it("selects the topmost ancestor when no subtree has a selected item", () => {
			const state = makeState(["root-rect"], {
				...commonAncestorObjects,
				"root-rect": rectObj("root-rect"),
			});
			const result = determineClickSelection(
				rectObj("rect-a", "group-a"),
				state,
				noMods,
			);
			expect(result).toEqual(["group-top"]);
		});
	});

	describe("additive modifiers (ctrl / meta / shift)", () => {
		it.each([
			["ctrl", ctrlMods],
			["meta", metaMods],
			["shift", shiftMods],
		])("adds to the selection with %s held", (_name, mods) => {
			const state = makeState(["root-rect"], {
				"root-rect": rectObj("root-rect"),
				"other-rect": rectObj("other-rect"),
			});
			const result = determineClickSelection(
				rectObj("other-rect"),
				state,
				mods,
			);
			expect(result).toEqual(["root-rect", "other-rect"]);
		});

		it.each([
			["ctrl", ctrlMods],
			["meta", metaMods],
			["shift", shiftMods],
		])("toggles an already selected object off with %s held", (_name, mods) => {
			const state = makeState(["root-rect"], baseObjects);
			const result = determineClickSelection(rectObj("root-rect"), state, mods);
			expect(result).toEqual([]);
		});
	});

	describe("a selected connector", () => {
		const connectorObjects = {
			...baseObjects,
			conn1: { id: "conn1", type: "connector" } as unknown as ObjectState,
		};

		it("is replaced by a plain click on a shape", () => {
			const state = makeState(["conn1"], connectorObjects);
			expect(
				determineClickSelection(rectObj("root-rect"), state, noMods),
			).toEqual(["root-rect"]);
		});

		it("is replaced rather than added to by an additive click on a shape", () => {
			const state = makeState(["conn1"], connectorObjects);
			expect(
				determineClickSelection(rectObj("root-rect"), state, ctrlMods),
			).toEqual(["root-rect"]);
		});
	});

	describe("objects inside a parent that is not a group", () => {
		// paper: a parent of another type, holding child1, child2 and the group
		// figure, which holds figRect
		const paperObjects = {
			paper: createPaperState(
				"paper",
				{ cx: 0, cy: 0, width: 100, height: 100 },
				["child1", "child2", "figure"],
			),
			child1: rectObj("child1", "paper"),
			child2: rectObj("child2", "paper"),
			figure: groupObj("figure", ["figRect"], "paper"),
			figRect: rectObj("figRect", "figure"),
		};

		it("selects the parent first, with nothing selected", () => {
			const state = makeState([], paperObjects);
			expect(
				determineClickSelection(rectObj("child1", "paper"), state, noMods),
			).toEqual(["paper"]);
		});

		it("selects the child when the parent is selected", () => {
			const state = makeState(["paper"], paperObjects);
			expect(
				determineClickSelection(rectObj("child1", "paper"), state, noMods),
			).toEqual(["child1"]);
		});

		it("adds a child beside a selected sibling with an additive click", () => {
			const state = makeState(["child2"], paperObjects);
			expect(
				determineClickSelection(rectObj("child1", "paper"), state, ctrlMods),
			).toEqual(["child2", "child1"]);
		});

		it("drills through the parent, then the group in it, to the shape", () => {
			const press = (selectedIds: string[]) =>
				determineClickSelection(
					rectObj("figRect", "figure"),
					makeState(selectedIds, paperObjects),
					noMods,
				);
			expect(press([])).toEqual(["paper"]);
			expect(press(["paper"])).toEqual(["figure"]);
			expect(press(["figure"])).toEqual(["figRect"]);
		});
	});

	describe("objects inside a flow", () => {
		// flow f stacks the texts a, b and the figure g of m1, m2; flow solo stacks only
		const flowObj = (id: string, childIds: string[]): ObjectState =>
			({ id, type: "flow", childIds }) as unknown as ObjectState;
		const textObj = (id: string, parentId: string): ObjectState =>
			({ id, type: "text", parentId }) as unknown as ObjectState;
		const flowObjects = {
			f: flowObj("f", ["a", "b", "g"]),
			a: textObj("a", "f"),
			b: textObj("b", "f"),
			g: { ...groupObj("g", ["m1", "m2"], "f"), type: "figure" } as ObjectState,
			m1: rectObj("m1", "g"),
			m2: rectObj("m2", "g"),
			solo: flowObj("solo", ["only"]),
			only: textObj("only", "solo"),
		};
		const press = (
			target: ObjectState,
			selectedIds: string[],
			mods: Mods = noMods,
		) =>
			determineClickSelection(
				target,
				makeState(selectedIds, flowObjects),
				mods,
			);

		it("selects the flow on the first press on a child", () => {
			expect(press(textObj("a", "f"), [])).toEqual(["f"]);
		});

		it("selects the child on the next press", () => {
			expect(press(textObj("a", "f"), ["f"])).toEqual(["a"]);
		});

		it("drills flow, then figure, then member", () => {
			const m1 = rectObj("m1", "g");
			expect(press(m1, [])).toEqual(["f"]);
			expect(press(m1, ["f"])).toEqual(["g"]);
			expect(press(m1, ["g"])).toEqual(["m1"]);
		});

		it("deselects the flow on an additive press on a child while it is selected", () => {
			expect(press(textObj("a", "f"), ["f"], ctrlMods)).toEqual([]);
		});

		it("selects a sibling at the same level, or adds it with an additive press", () => {
			expect(press(textObj("b", "f"), ["a"])).toEqual(["b"]);
			expect(press(textObj("b", "f"), ["a"], ctrlMods)).toEqual(["a", "b"]);
		});

		it("aligns a press in a figure to a selected sibling of the figure", () => {
			// a sits beside g in f, so the press stops at g, the level of a
			expect(press(rectObj("m1", "g"), ["a"])).toEqual(["g"]);
		});

		it("folds into the flow once an additive press completes its children", () => {
			// m1's figure is aligned to a and b (common ancestor f), completing f
			expect(press(rectObj("m1", "g"), ["a", "b"], ctrlMods)).toEqual(["f"]);
		});

		it("selects a one-child flow's child, not folding it back into the flow", () => {
			const only = textObj("only", "solo");
			expect(press(only, [])).toEqual(["solo"]);
			expect(press(only, ["solo"])).toEqual(["only"]);
		});
	});

	describe("integration with autoSelectParentGroups", () => {
		it("selects the parent group when all children of a group are selected", () => {
			const state = makeState(["rect1"], baseObjects);
			// Add rect2 with Ctrl -> rect1 + rect2 completes group1's children -> promote to group1
			const result = determineClickSelection(
				rectObj("rect2", "group1"),
				state,
				ctrlMods,
			);
			expect(result).not.toBeNull();
			expect(result).toContain("group1");
			expect(result).not.toContain("rect1");
			expect(result).not.toContain("rect2");
		});
	});
});
