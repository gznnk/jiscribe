import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createTestState } from "../../../../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../../../../reducer/CanvasActions";
import { createCanvasReducer } from "../../../../reducer/canvasReducer";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { createMultiSelectGroup } from "../../../../selection/readers/createMultiSelectGroup";
import type {
	CanvasEvent,
	EventType,
} from "../../../registry/GestureHandlerTypes";
import { FlowDropDragHandler } from "../FlowDropDragHandler";

/**
 * Which frames of a move drag the flow drag handler takes, read off what the drag
 * settled at its start (FlowDragFacts) and the pointer alone.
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

/** flow-1 (x 100 to 500, from y 100) stacks rect-a and rect-b; rect-out and group-1 below it. */
const flowDoc = (): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: "flow-1",
				type: "flow",
				x: 100,
				y: 100,
				width: 400,
				children: [rect("rect-a"), rect("rect-b")],
			},
			rect("rect-out", 100, 500),
			{
				id: "group-1",
				type: "group",
				children: [rect("rect-g1", 600, 500), rect("rect-g2", 720, 500)],
			},
		],
	}) as unknown as CanvasDoc;

const OVER_FLOW: Point = { x: 300, y: 150 };
const OUTSIDE: Point = { x: 300, y: 800 };

const event = (
	type: EventType,
	targetId: string,
	pointer: Point,
	alt = false,
): CanvasEvent =>
	({
		type,
		button: 0,
		pointerType: "mouse",
		targetKind: "object",
		targetId,
		start: pointer,
		last: pointer,
		clientLast: pointer,
		delta: { x: 0, y: 0 },
		clientDelta: { x: 0, y: 0 },
		mods: { shift: false, alt, ctrl: true, meta: false },
	}) as unknown as CanvasEvent;

/** The state right after a dragStart on `targetId`, `ids` selected beforehand. */
const startedOn = (
	ids: string[],
	targetId: string,
	doc: CanvasDoc = flowDoc(),
): CanvasControllerState => {
	const state = createTestState(doc);
	const selected = {
		...state,
		selection: selectionOf(ids),
		multiSelectGroup:
			ids.length > 1
				? createMultiSelectGroup(ids, state.objects, registries)
				: null,
	};
	return reducer(selected, {
		type: "GESTURE",
		gesture: event("dragStart", targetId, OUTSIDE),
	} as unknown as CanvasAction);
};

const supports = (
	state: CanvasControllerState,
	type: EventType,
	pointer: Point,
	alt = false,
): boolean =>
	FlowDropDragHandler.supports(event(type, "x", pointer, alt), state);

describe("the frames the flow drag handler takes", () => {
	it("are every frame of a drag holding a flow's child, wherever the pointer is", () => {
		const state = startedOn(["rect-a"], "rect-a");

		for (const type of ["dragStart", "drag", "dragEnd"] as const) {
			expect(supports(state, type, OUTSIDE)).toBe(true);
			expect(supports(state, type, OVER_FLOW)).toBe(true);
			expect(supports(state, type, OVER_FLOW, true)).toBe(true);
		}
	});

	it("are the frames a drag of shapes at the root spends over a flow, Alt not held", () => {
		const state = startedOn(["rect-out"], "rect-out");

		expect(supports(state, "drag", OUTSIDE)).toBe(false);
		expect(supports(state, "drag", OVER_FLOW)).toBe(true);
		expect(supports(state, "dragEnd", OVER_FLOW)).toBe(true);
		expect(supports(state, "drag", OVER_FLOW, true)).toBe(false);
	});

	it("are none of a drag of a shape inside a group, over a flow too", () => {
		const state = startedOn(["rect-g1"], "rect-g1");

		expect(supports(state, "drag", OVER_FLOW)).toBe(false);
	});

	it("are none with no drag open, no flow facts, or no flow", () => {
		const started = startedOn(["rect-out"], "rect-out");
		const noFlowDoc = {
			version: 1,
			root: [rect("rect-out", 100, 500)],
		} as unknown as CanvasDoc;

		expect(supports({ ...started, drag: null }, "drag", OVER_FLOW)).toBe(false);
		expect(
			supports(
				{
					...started,
					drag: started.drag && {
						...started.drag,
						startSnapshot: { ...started.drag.startSnapshot, extras: undefined },
					},
				},
				"drag",
				OVER_FLOW,
			),
		).toBe(false);
		expect(
			supports(
				startedOn(["rect-out"], "rect-out", noFlowDoc),
				"drag",
				OVER_FLOW,
			),
		).toBe(false);
	});

	it("are none for an event other than the drag's own", () => {
		const state = startedOn(["rect-a"], "rect-a");

		for (const type of [
			"click",
			"pressed",
			"doubleClick",
			"dragOver",
		] as const) {
			expect(supports(state, type, OVER_FLOW)).toBe(false);
		}
	});

	it("are decided without the selection or the root", () => {
		const throwing = <T extends object>(target: T): T =>
			new Proxy(target, {
				get: () => {
					throw new Error("read");
				},
			});
		for (const [ids, target] of [
			[["rect-a"], "rect-a"],
			[["rect-out"], "rect-out"],
		] as const) {
			const started = startedOn([...ids], target);
			const state = {
				...started,
				selection: throwing(started.selection),
				rootIds: throwing([...started.rootIds]),
			};

			for (const type of ["drag", "dragEnd"] as const) {
				expect(() => supports(state, type, OVER_FLOW)).not.toThrow();
				expect(() => supports(state, type, OUTSIDE)).not.toThrow();
			}
		}
	});
});
