import { GroupFeatures } from "@jiscribe/doc/model/objects/primitives/group/GroupDoc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { selectionOf } from "../../__tests__/support/selectionOf";
import type { CanvasSelection } from "../../CanvasSelection";
import { getSelectionCenter } from "../getSelectionCenter";

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const makeRect = (id: string, cx: number, cy: number): ObjectState =>
	({
		id,
		type: "rect",
		cx,
		cy,
		width: 100,
		height: 100,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as ObjectState;

const makeGroup = (id: string, cx: number, cy: number): ObjectState =>
	({
		id,
		type: "group",
		features: GroupFeatures,
		cx,
		cy,
		width: 100,
		height: 100,
		rotation: 0,
		childIds: [],
	}) as unknown as GroupState as ObjectState;

const makePoly = (
	id: string,
	points: { x: number; y: number }[],
): ObjectState =>
	({
		id,
		type: "polyline",
		points,
	}) as unknown as ObjectState;

const makeState = (
	params: Partial<CanvasControllerState> & {
		selection: CanvasSelection;
		objects: Record<string, ObjectState>;
	},
): CanvasControllerState =>
	({
		multiSelectGroup: null,
		lastDuplicate: null,
		...params,
	}) as unknown as CanvasControllerState;

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("getSelectionCenter", () => {
	it("empty ids → null", () => {
		const state = makeState({ selection: selectionOf([]), objects: {} });
		expect(getSelectionCenter(state, [])).toBeNull();
	});

	it("multi-selection + multiSelectGroup → the group's cx/cy", () => {
		const state = makeState({
			selection: selectionOf(["r1", "r2"]),
			objects: {},
			multiSelectGroup: { cx: 50, cy: 60 } as unknown as GroupState,
		});
		expect(getSelectionCenter(state, ["r1", "r2"])).toEqual({
			cx: 50,
			cy: 60,
		});
	});

	it("multi-selection but multiSelectGroup is null → null", () => {
		const state = makeState({
			selection: selectionOf(["r1", "r2"]),
			objects: {},
		});
		expect(getSelectionCenter(state, ["r1", "r2"])).toBeNull();
	});

	it("single group → center of the children's union bounding box", () => {
		const r = makeRect("r1", 30, 40);
		const g = {
			...makeGroup("g1", 999, 999), // stored frame is ignored; children win
			childIds: ["r1"],
		} as unknown as ObjectState;
		const state = makeState({
			selection: selectionOf(["g1"]),
			objects: { g1: g, r1: r },
		});
		expect(getSelectionCenter(state, ["g1"])).toEqual({ cx: 30, cy: 40 });
	});

	it("single group without valid children → null", () => {
		const g = makeGroup("g1", 10, 20);
		const state = makeState({
			selection: selectionOf(["g1"]),
			objects: { g1: g },
		});
		expect(getSelectionCenter(state, ["g1"])).toBeNull();
	});

	it("single rect (TransformedFrame) → cx/cy", () => {
		const r = makeRect("r1", 30, 40);
		const state = makeState({
			selection: selectionOf(["r1"]),
			objects: { r1: r },
		});
		expect(getSelectionCenter(state, ["r1"])).toEqual({ cx: 30, cy: 40 });
	});

	it("single poly → bounding box center", () => {
		const p = makePoly("p1", [
			{ x: 0, y: 0 },
			{ x: 100, y: 200 },
		]);
		const state = makeState({
			selection: selectionOf(["p1"]),
			objects: { p1: p },
		});
		expect(getSelectionCenter(state, ["p1"])).toEqual({ cx: 50, cy: 100 });
	});

	it("object does not exist → null", () => {
		const state = makeState({ selection: selectionOf(["x"]), objects: {} });
		expect(getSelectionCenter(state, ["x"])).toBeNull();
	});
});
