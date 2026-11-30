import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import * as atHead from "./support/objectDragStartAtHead";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createTestState } from "../../../../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../../../../reducer/CanvasActions";
import { createCanvasReducer } from "../../../../reducer/canvasReducer";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { createMultiSelectGroup } from "../../../../selection/readers/createMultiSelectGroup";

/**
 * What one dragStart on an object leaves in the state, held against what it left
 * before ObjectEventHandler routed to sub-handlers (support/objectDragStartAtHead).
 * The split moved what a drag settles about flows into the start snapshot's
 * `extras` and the drag's `flowDrop`, so those are not compared; neither are
 * `history` and `dragStartCaches`, which no object handler writes.
 */

const registries = createTestRegistries();
const reducer = createCanvasReducer(registries);

const rect = (id: string, x = 0, y = 0) => ({
	id,
	type: "rect",
	x,
	y,
	width: 100,
	height: 40,
});

/** flow-1 stacks rect-a and rect-b; rect-out at the root; group-1 holds rect-g1 and rect-g2. */
const doc = {
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			x: 100,
			y: 100,
			width: 400,
			padding: 20,
			gap: 10,
			children: [rect("rect-a"), rect("rect-b")],
		},
		rect("rect-out", 100, 500),
		{
			id: "group-1",
			type: "group",
			children: [rect("rect-g1", 600, 500), rect("rect-g2", 720, 500)],
		},
	],
} as unknown as CanvasDoc;

const withSelection = (ids: string[]): CanvasControllerState => {
	const state = createTestState(doc);
	return {
		...state,
		selection: selectionOf(ids),
		multiSelectGroup:
			ids.length > 1
				? createMultiSelectGroup(ids, state.objects, registries)
				: null,
	};
};

/** A dragStart pressed at `id`'s centre, the pointer 7 right and 3 down, snapping on. */
const dragStartOn = (
	state: CanvasControllerState,
	id: string,
): CanvasControllerState => {
	const center = state.objects[id] as unknown as { cx: number; cy: number };
	const start: Point = { x: center.cx, y: center.cy };
	const pointer: Point = { x: start.x + 7, y: start.y + 3 };
	return reducer(state, {
		type: "GESTURE",
		gesture: {
			type: "dragStart",
			button: 0,
			pointerType: "mouse",
			targetKind: "object",
			targetId: id,
			start,
			last: pointer,
			clientLast: pointer,
			delta: { x: 7, y: 3 },
			clientDelta: { x: 7, y: 3 },
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		},
	} as unknown as CanvasAction);
};

/** The state without what the comparison leaves out. */
const comparable = (state: CanvasControllerState) => {
	const {
		drag,
		history: _history,
		dragStartCaches: _dragStartCaches,
		...rest
	} = state;
	if (drag === null) {
		return { ...rest, drag };
	}
	const {
		flowDrop: _flowDrop,
		isMoveBlocked: _isMoveBlocked,
		startSnapshot,
		...dragRest
	} = drag as typeof drag & Record<string, unknown>;
	const { extras: _extras, ...snapshotRest } =
		startSnapshot as typeof startSnapshot & Record<string, unknown>;
	return { ...rest, drag: { ...dragRest, startSnapshot: snapshotRest } };
};

describe("the state one dragStart on an object leaves", () => {
	it("is what it was before the split, for a shape at the root it selects", () => {
		expect(comparable(dragStartOn(createTestState(doc), "rect-out"))).toEqual(
			atHead.rootShape,
		);
	});

	it("is what it was before the split, for a flow's child it selects", () => {
		expect(comparable(dragStartOn(createTestState(doc), "rect-a"))).toEqual(
			atHead.flowChild,
		);
	});

	it("is what it was before the split, for a selection that moves nothing", () => {
		expect(
			comparable(dragStartOn(withSelection(["rect-a", "rect-g1"]), "rect-a")),
		).toEqual(atHead.blocked);
	});

	it("is what it was before the split, for a shape inside a group", () => {
		expect(
			comparable(dragStartOn(withSelection(["rect-g1"]), "rect-g1")),
		).toEqual(atHead.groupInner);
	});
});
