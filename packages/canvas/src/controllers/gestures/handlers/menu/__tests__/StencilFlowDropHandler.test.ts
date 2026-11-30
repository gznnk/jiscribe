import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { FlowState } from "../../../../../states/objects/primitives/flow/FlowState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createTestState } from "../../../../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../../../../reducer/CanvasActions";
import { createCanvasReducer } from "../../../../reducer/canvasReducer";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { readDragStartExtra } from "../../../../utils/dragStartExtras";
import type {
	CanvasEvent,
	EventType,
} from "../../../registry/GestureHandlerTypes";
import {
	STENCIL_FLOW_DROP_FACTS_KEY,
	StencilFlowDropHandler,
} from "../StencilFlowDropHandler";

/**
 * Which frames of a drag off the StencilLibrary the flow drop handler takes, what
 * a frame shows and what the release writes.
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

/** flow-1 (x 100 to 500, from y 100) stacks rect-a and rect-b; rect-out below it. */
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
		],
	}) as unknown as CanvasDoc;

const noFlowDoc = (): CanvasDoc =>
	({ version: 1, root: [rect("rect-out", 100, 500)] }) as unknown as CanvasDoc;

const OVER_FLOW: Point = { x: 300, y: 105 };
const OUTSIDE: Point = { x: 300, y: 800 };

const event = (
	type: EventType,
	pointer: Point,
	presetId = "rect",
	alt = false,
): CanvasEvent =>
	({
		type,
		button: 0,
		pointerType: "mouse",
		targetKind: "menu",
		targetId: "stencil-library",
		targetAction: `item:${presetId}`,
		start: OUTSIDE,
		last: pointer,
		clientLast: pointer,
		delta: { x: 0, y: 0 },
		clientDelta: { x: 0, y: 0 },
		mods: { shift: false, alt, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

/** The state right after a dragStart off the library item `presetId`. */
const startedWith = (
	presetId = "rect",
	doc: CanvasDoc = flowDoc(),
): CanvasControllerState =>
	reducer(createTestState(doc), {
		type: "GESTURE",
		gesture: event("dragStart", OUTSIDE, presetId),
	} as unknown as CanvasAction);

const supports = (
	state: CanvasControllerState,
	type: EventType,
	pointer: Point,
	alt = false,
): boolean =>
	StencilFlowDropHandler.supports(event(type, pointer, "rect", alt), state);

describe("the facts a stencil drag settles at its dragStart", () => {
	it("list the flows at the root and whether a flow stacks the preset's shape", () => {
		const rectFacts = readDragStartExtra(
			startedWith("rect").drag?.startSnapshot,
			STENCIL_FLOW_DROP_FACTS_KEY,
		);
		const flowFacts = readDragStartExtra(
			startedWith("flow").drag?.startSnapshot,
			STENCIL_FLOW_DROP_FACTS_KEY,
		);

		expect(rectFacts).toEqual({ flowIds: ["flow-1"], isStackable: true });
		expect(flowFacts?.isStackable).toBe(false);
	});

	it("are not filed for a drag that is not a stencil drag", () => {
		const state = createTestState(flowDoc());

		expect(
			StencilFlowDropHandler.beforeDragStart?.(
				state,
				event("dragStart", OUTSIDE),
				registries,
			),
		).toBe(state);
	});
});

describe("the frames the stencil flow drop handler takes", () => {
	it("are the drag and dragEnd frames over a flow, Alt not held", () => {
		const state = startedWith();

		expect(supports(state, "drag", OVER_FLOW)).toBe(true);
		expect(supports(state, "dragEnd", OVER_FLOW)).toBe(true);
	});

	it("are none of a dragStart", () => {
		expect(supports(startedWith(), "dragStart", OVER_FLOW)).toBe(false);
	});

	it("are none outside every flow", () => {
		expect(supports(startedWith(), "drag", OUTSIDE)).toBe(false);
	});

	it("are none while Alt is held", () => {
		expect(supports(startedWith(), "drag", OVER_FLOW, true)).toBe(false);
	});

	it("are none in a document with no flow", () => {
		const state = startedWith("rect", noFlowDoc());

		expect(supports(state, "drag", OVER_FLOW)).toBe(false);
	});

	it("are none of a preset a flow does not stack", () => {
		const state = startedWith("flow");

		expect(
			StencilFlowDropHandler.supports(event("drag", OVER_FLOW, "flow"), state),
		).toBe(false);
	});
});

describe("a frame the stencil flow drop handler takes", () => {
	it("holds the target under the pointer, the ghost on the pointer and no snap", () => {
		const started = startedWith();
		const withFeedback = {
			...started,
			drag: started.drag && {
				...started.drag,
				snapFeedback: { lines: [] } as never,
			},
		} as CanvasControllerState;

		const next = StencilFlowDropHandler.handle(
			withFeedback,
			event("drag", OVER_FLOW),
			registries,
		);

		expect(next.drag?.kind).toBe("stencil");
		if (next.drag?.kind !== "stencil") {
			return;
		}
		expect(next.drag.flowDrop?.target).toMatchObject({
			flowId: "flow-1",
			index: 0,
		});
		expect(next.drag.ghostPosition).toEqual(OVER_FLOW);
		expect(next.drag.snapFeedback).toBeNull();
	});
});

describe("the release the stencil flow drop handler takes", () => {
	const release = (pointer: Point) => {
		const started = startedWith();
		const held = StencilFlowDropHandler.handle(
			started,
			event("drag", pointer),
			registries,
		);
		return {
			started,
			released: StencilFlowDropHandler.handle(
				held,
				event("dragEnd", pointer),
				registries,
			),
		};
	};

	it("makes the shape a child of the flow at the target's place, selected", () => {
		const { started, released } = release(OVER_FLOW);
		const [placedId] = released.selection.objectIds;

		expect(released.selection.objectIds).toHaveLength(1);
		expect((released.objects["flow-1"] as FlowState).childIds).toEqual([
			placedId,
			"rect-a",
			"rect-b",
		]);
		expect(released.objects[placedId]?.parentId).toBe("flow-1");
		expect(released.rootIds).toEqual(started.rootIds);
		expect(released.multiSelectGroup).toBeNull();
		expect(released.commitVersion).toBe(started.commitVersion + 1);
	});
});
