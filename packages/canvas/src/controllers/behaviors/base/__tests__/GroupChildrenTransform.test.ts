import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { ObjectBehaviorRegistry } from "../../../gestures/registry/ObjectBehaviorRegistry";
import { rotateChildren, transformChildren } from "../GroupChildrenTransform";

type MarkedState = ObjectState & { mark?: string };

const makeObject = (id: string, type: string): ObjectState =>
	({ id, type }) as unknown as ObjectState;

const makeGroup = (id: string, childIds: string[]): GroupState =>
	({ id, type: "group", childIds }) as unknown as GroupState;

/** Marks what it is given, so a result shows which function made it and from what. */
const createMarkingRegistry = (): ObjectBehaviorRegistry => {
	const objectBehavior = new ObjectBehaviorRegistry();
	for (const type of ["rect", "group"]) {
		objectBehavior.register<MarkedState>(type, {
			moveByDelta: (state) => state,
			transformByGroup: (state, groupStart, groupEnd) => ({
				...state,
				mark: `transformed ${groupStart.id}>${groupEnd.id}`,
			}),
			rotateByGroup: (state, rotationRootGroup, endGroupRotation) => ({
				...state,
				mark: `rotated ${rotationRootGroup.id} to ${endGroupRotation}`,
			}),
		});
	}
	return objectBehavior;
};

// root > [a, inner > [b, deep > [c]], d]; "note" has no behavior, "gone" no state.
const rootGroup = makeGroup("root", ["a", "inner", "note", "gone", "d"]);
const allObjects: Record<string, ObjectState> = {
	root: rootGroup,
	a: makeObject("a", "rect"),
	inner: makeGroup("inner", ["b", "deep"]),
	b: makeObject("b", "rect"),
	deep: makeGroup("deep", ["c"]),
	c: makeObject("c", "rect"),
	note: makeObject("note", "note"),
	d: makeObject("d", "rect"),
};

const readMarks = (objects: Record<string, ObjectState>): [string, string][] =>
	Object.entries(objects).map(([id, object]) => [
		id,
		(object as MarkedState).mark ?? "",
	]);

describe("transformChildren", () => {
	it("gives every descendant against the root group, a child before its own children", () => {
		const rootGroupEnd = makeGroup("root-end", rootGroup.childIds);

		const transformed = transformChildren(
			rootGroup,
			rootGroupEnd,
			rootGroup,
			allObjects,
			createMarkingRegistry(),
		);

		const mark = "transformed root>root-end";
		expect(readMarks(transformed)).toEqual([
			["a", mark],
			["inner", mark],
			["b", mark],
			["deep", mark],
			["c", mark],
			["d", mark],
		]);
	});

	it("starts from the group it is given, not from the root", () => {
		const transformed = transformChildren(
			rootGroup,
			rootGroup,
			allObjects.inner as GroupState,
			allObjects,
			createMarkingRegistry(),
		);

		expect(Object.keys(transformed)).toEqual(["b", "deep", "c"]);
	});

	it("goes into a group whose own type has no behavior", () => {
		const objectBehavior = new ObjectBehaviorRegistry();
		objectBehavior.register<MarkedState>("rect", {
			moveByDelta: (state) => state,
			transformByGroup: (state) => state,
			rotateByGroup: (state) => state,
		});

		const transformed = transformChildren(
			rootGroup,
			rootGroup,
			rootGroup,
			allObjects,
			objectBehavior,
		);

		expect(Object.keys(transformed)).toEqual(["a", "b", "c", "d"]);
	});
});

describe("rotateChildren", () => {
	it("gives every descendant against the root group, a child before its own children", () => {
		const rotated = rotateChildren(
			rootGroup,
			90,
			rootGroup,
			allObjects,
			createMarkingRegistry(),
		);

		const mark = "rotated root to 90";
		expect(readMarks(rotated)).toEqual([
			["a", mark],
			["inner", mark],
			["b", mark],
			["deep", mark],
			["c", mark],
			["d", mark],
		]);
	});
});
