import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { FlowState } from "../../../../../states/objects/primitives/flow/FlowState";
import { clickPlacedPlugin } from "../../../../__tests__/support/clickPlacedPlugin";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createTestState } from "../../../../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../../../../reducer/CanvasActions";
import { createCanvasReducer } from "../../../../reducer/canvasReducer";
import { createCanvasRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../../selection/__tests__/support/textSlotPartSelection";
import { readTextEditDraft } from "../../../../utils/readTextEditDraft";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { StencilLibraryItemHandler } from "../StencilLibraryItemHandler";

// `pin` is the click-placed (non-drag-drawn) stand-in the plugin supplies.
const registries = createCanvasRegistries({ plugins: [clickPlacedPlugin] });

const bodyOf = (state: CanvasControllerState, id: string): unknown =>
	(state.objects[id] as unknown as { text?: { body?: { text?: unknown } } })
		.text?.body?.text;

const makeState = (): CanvasControllerState =>
	({
		registries,
		objects: {},
		rootIds: [],
		selection: selectionOf([]),
		multiSelectGroup: null,
		mode: { kind: "normal" },
		drag: null,
		objectMenuOpenId: null,
		contextMenuPosition: { x: 1, y: 1 },
		commitVersion: 0,
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
	}) as unknown as CanvasControllerState;

const makeEvent = (
	type: "pressed" | "click",
	targetAction: string | undefined,
	targetKind = "menu",
	targetId = "stencil-library",
): CanvasEvent =>
	({
		type,
		targetKind,
		targetId,
		targetAction,
		button: 0,
		last: { x: 100, y: 100 },
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

describe("StencilLibraryItemHandler", () => {
	describe("supports", () => {
		it("accepts only (kind=menu, id=stencil-library)", () => {
			expect(
				StencilLibraryItemHandler.supports(
					makeEvent("click", "item:rect"),
					makeState(),
				),
			).toBe(true);
			expect(
				StencilLibraryItemHandler.supports(
					makeEvent("click", "item:rect", "menu", "object-menu"),
					makeState(),
				),
			).toBe(false);
			expect(
				StencilLibraryItemHandler.supports(
					makeEvent("click", "item:rect", "control"),
					makeState(),
				),
			).toBe(false);
		});
	});

	it("a click on a bounds-drawing shape (rect) enters drawing mode, and a second click leaves it", () => {
		const entered = StencilLibraryItemHandler.handle(
			makeState(),
			makeEvent("click", "item:rect"),
			registries,
		);
		expect(entered.mode).toMatchObject({
			kind: "draw",
			preset: { id: "rect" },
		});

		const left = StencilLibraryItemHandler.handle(
			entered,
			makeEvent("click", "item:rect"),
			registries,
		);
		expect(left.mode.kind).toBe("normal");
	});

	it("a click on a non-bounds-drawing shape places it at the viewport center", () => {
		const next = StencilLibraryItemHandler.handle(
			makeState(),
			makeEvent("click", "item:pin"),
			registries,
		);
		expect(next.rootIds).toHaveLength(1);
		expect(next.mode.kind).toBe("normal");
		expect(next.commitVersion).toBe(1);
	});

	it("a click that places a shape drops the multiSelectGroup of the selection it replaces", () => {
		const state = {
			...makeState(),
			selection: selectionOf(["rect-1", "rect-2"]),
			multiSelectGroup: { id: "multi-select-group" },
		} as unknown as CanvasControllerState;
		const next = StencilLibraryItemHandler.handle(
			state,
			makeEvent("click", "item:pin"),
			registries,
		);
		expect(next.selection.objectIds).toEqual([next.rootIds[0]]);
		expect(next.multiSelectGroup).toBeNull();
	});

	it("a click that places a shape commits an open text edit onto its own owner first", () => {
		const edited = {
			id: "rect-1",
			type: "rect",
			text: { body: { text: "" } },
		} as unknown as ObjectState;
		const state = {
			...makeState(),
			objects: { "rect-1": edited },
			rootIds: ["rect-1"],
			selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
			mode: { kind: "textEdit", draft: { text: "typed" } },
		} as CanvasControllerState;

		const next = StencilLibraryItemHandler.handle(
			state,
			makeEvent("click", "item:pin"),
			registries,
		);

		expect(bodyOf(next, "rect-1")).toBe("typed");
		expect(readTextEditDraft(next)).toBeNull();
		// The owner is the selection, so had the draft outlived the placement it
		// would have followed the selection onto the shape just placed.
		const placedId = next.rootIds[1];
		expect(next.objects[placedId]).not.toHaveProperty("text");
	});

	it("a drag off an item commits an open text edit before it clears the selection", () => {
		const edited = {
			id: "rect-1",
			type: "rect",
			text: { body: { text: "" } },
		} as unknown as ObjectState;
		const state = {
			...makeState(),
			objects: { "rect-1": edited },
			rootIds: ["rect-1"],
			selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
			mode: { kind: "textEdit", draft: { text: "typed" } },
		} as CanvasControllerState;

		const next = StencilLibraryItemHandler.handle(
			state,
			{
				...makeEvent("click", "item:rect"),
				type: "dragStart",
			} as CanvasEvent,
			registries,
		);

		expect(bodyOf(next, "rect-1")).toBe("typed");
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.selection.objectIds).toEqual([]);
	});

	it("an unknown preset id does nothing", () => {
		const state = makeState();
		const next = StencilLibraryItemHandler.handle(
			state,
			makeEvent("click", "item:no-such-preset"),
			registries,
		);
		expect(next.rootIds).toHaveLength(0);
		expect(next.mode.kind).toBe("normal");
	});

	it("a pressed closes the context menu without placing or drawing", () => {
		const next = StencilLibraryItemHandler.handle(
			makeState(),
			makeEvent("pressed", "item:rect"),
			registries,
		);
		expect(next.contextMenuPosition).toBeNull();
		expect(next.rootIds).toHaveLength(0);
		expect(next.mode.kind).toBe("normal");
	});

	describe("closes an open category flyout and the Other shapes popover when the item is used", () => {
		const openState = (): CanvasControllerState =>
			({
				...makeState(),
				stencilLibraryOpenCategory: "flowchart",
				isOtherShapesPopoverOpen: true,
			}) as CanvasControllerState;

		it("on a click that enters drawing mode (rect)", () => {
			const next = StencilLibraryItemHandler.handle(
				openState(),
				makeEvent("click", "item:rect"),
				registries,
			);
			expect(next.stencilLibraryOpenCategory).toBeNull();
			expect(next.isOtherShapesPopoverOpen).toBe(false);
		});

		it("on a click that places a non-drawable shape", () => {
			const next = StencilLibraryItemHandler.handle(
				openState(),
				makeEvent("click", "item:pin"),
				registries,
			);
			expect(next.stencilLibraryOpenCategory).toBeNull();
			expect(next.isOtherShapesPopoverOpen).toBe(false);
		});

		it("on a click that disarms the preset already armed", () => {
			const armed = StencilLibraryItemHandler.handle(
				makeState(),
				makeEvent("click", "item:rect"),
				registries,
			);
			const next = StencilLibraryItemHandler.handle(
				{ ...armed, isOtherShapesPopoverOpen: true },
				makeEvent("click", "item:rect"),
				registries,
			);
			expect(next.mode.kind).toBe("normal");
			expect(next.isOtherShapesPopoverOpen).toBe(false);
		});

		it("on drag start", () => {
			const dragStart = {
				type: "dragStart",
				targetKind: "menu",
				targetId: "stencil-library",
				targetAction: "item:rect",
				button: 0,
				last: { x: 100, y: 100 },
				mods: { shift: false, alt: false, ctrl: false, meta: false },
			} as unknown as CanvasEvent;
			const next = StencilLibraryItemHandler.handle(
				openState(),
				dragStart,
				registries,
			);
			expect(next.stencilLibraryOpenCategory).toBeNull();
			expect(next.isOtherShapesPopoverOpen).toBe(false);
		});
	});

	describe("a drag frame over a flow", () => {
		const flowReducer = createCanvasReducer(registries);
		/** flow-1 (x 100 to 500, from y 100) stacks rect-a; rect-out lies below it, a line to snap to. */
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
						children: [
							{
								id: "rect-a",
								type: "rect",
								x: 0,
								y: 0,
								width: 100,
								height: 40,
							},
						],
					},
					{
						id: "rect-out",
						type: "rect",
						x: 100,
						y: 500,
						width: 100,
						height: 40,
					},
				],
			}) as unknown as CanvasDoc;
		const OVER_FLOW: Point = { x: 300, y: 105 };
		// 3px right of rect-out's left edge with a 100-wide ghost: close enough to snap.
		const OUTSIDE: Point = { x: 153, y: 800 };

		const dragEvent = (
			type: "dragStart" | "drag" | "dragEnd",
			pointer: Point,
			ctrl = false,
		): CanvasEvent =>
			({
				...makeEvent("click", "item:rect"),
				type,
				last: pointer,
				mods: { shift: false, alt: false, ctrl, meta: false },
			}) as unknown as CanvasEvent;

		const started = (): CanvasControllerState =>
			flowReducer(createTestState(flowDoc()), {
				type: "GESTURE",
				gesture: dragEvent("dragStart", OUTSIDE),
			} as unknown as CanvasAction);

		const flowDropOf = (state: CanvasControllerState) =>
			state.drag?.kind === "stencil" ? state.drag.flowDrop : "no stencil drag";

		it("goes to the flow drop handler, which shows the insertion line", () => {
			const held = StencilLibraryItemHandler.handle(
				started(),
				dragEvent("drag", OVER_FLOW),
				registries,
			);

			expect(flowDropOf(held)).toMatchObject({
				target: { flowId: "flow-1", index: 0 },
			});
		});

		it("is followed outside every flow by a free frame that snaps", () => {
			const held = StencilLibraryItemHandler.handle(
				started(),
				dragEvent("drag", OUTSIDE),
				registries,
			);

			expect(flowDropOf(held)).toBeUndefined();
			expect(held.drag?.snapFeedback).not.toBeNull();
		});

		it("leaves no insertion line once the pointer leaves the flow, snapping", () => {
			const over = StencilLibraryItemHandler.handle(
				started(),
				dragEvent("drag", OVER_FLOW),
				registries,
			);
			const out = StencilLibraryItemHandler.handle(
				over,
				dragEvent("drag", OUTSIDE),
				registries,
			);

			expect(flowDropOf(out)).toBeUndefined();
		});

		it("leaves no insertion line once the pointer leaves the flow, the snap held off", () => {
			const over = StencilLibraryItemHandler.handle(
				started(),
				dragEvent("drag", OVER_FLOW),
				registries,
			);
			const out = StencilLibraryItemHandler.handle(
				over,
				dragEvent("drag", OUTSIDE, true),
				registries,
			);

			expect(flowDropOf(out)).toBeUndefined();
		});

		it("released over the flow stacks the new shape in it; released outside, puts it at the root", () => {
			const overReleased = StencilLibraryItemHandler.handle(
				started(),
				dragEvent("dragEnd", OVER_FLOW),
				registries,
			);
			const outReleased = StencilLibraryItemHandler.handle(
				started(),
				dragEvent("dragEnd", OUTSIDE),
				registries,
			);
			const [overId] = overReleased.selection.objectIds;
			const [outId] = outReleased.selection.objectIds;

			expect((overReleased.objects["flow-1"] as FlowState).childIds).toEqual([
				overId,
				"rect-a",
			]);
			expect(overReleased.rootIds).not.toContain(overId);
			expect(outReleased.rootIds.at(-1)).toBe(outId);
			expect(outReleased.objects[outId]?.parentId).toBeUndefined();
		});
	});
});
