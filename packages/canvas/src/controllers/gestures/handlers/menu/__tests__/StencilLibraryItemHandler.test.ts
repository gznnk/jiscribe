import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { NestedCanvasState } from "../../../../../states/objects/primitives/canvas/NestedCanvasState";
import { clickPlacedPlugin } from "../../../../__tests__/support/clickPlacedPlugin";
import {
	createTestPathDrawMode,
	createTestPathPreview,
} from "../../../../__tests__/support/createTestPathDraw";
import type {
	CanvasControllerState,
	CanvasDrag,
} from "../../../../CanvasTypes";
import { createCanvasRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../../selection/__tests__/support/textSlotPartSelection";
import { readTextEditDraft } from "../../../../utils/uiState/readTextEditDraft";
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
		enteredCanvas: null,
		commitVersion: 0,
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
	}) as unknown as CanvasControllerState;

const makeEvent = (
	type: "pressed" | "click" | "dragStart" | "dragEnd",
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

/** The drag as handleGesture opens it, before the handler claims it. */
const openedDrag = {
	kind: "inert",
	startSnapshot: { objects: {}, snapCandidates: null },
	snapFeedback: null,
	axisLockFeedback: null,
	edgeScrollEnabled: false,
} as unknown as CanvasDrag;

describe("StencilLibraryItemHandler", () => {
	describe("supports", () => {
		it("accepts only (kind=menu, id=stencil-library)", () => {
			expect(
				StencilLibraryItemHandler.supports(makeEvent("click", "item:rect")),
			).toBe(true);
			expect(
				StencilLibraryItemHandler.supports(
					makeEvent("click", "item:rect", "menu", "object-menu"),
				),
			).toBe(false);
			expect(
				StencilLibraryItemHandler.supports(
					makeEvent("click", "item:rect", "control"),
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

	describe("a canvas item", () => {
		/** Drags the item from the library onto the canvas and lets go. */
		const dragCanvasOut = (
			state: CanvasControllerState,
		): CanvasControllerState =>
			(["dragStart", "dragEnd"] as const).reduce<CanvasControllerState>(
				(current, type) =>
					StencilLibraryItemHandler.handle(
						current,
						makeEvent(type, "item:canvas"),
						registries,
					),
				{ ...state, drag: openedDrag },
			);

		const nestedDocsOf = ({
			rootIds,
			objects,
		}: CanvasControllerState): CanvasDoc[] =>
			rootIds.map((id) => (objects[id] as NestedCanvasState).doc);

		it("arms drawing on a click, and dragged out places an empty frame", () => {
			const armed = StencilLibraryItemHandler.handle(
				makeState(),
				makeEvent("click", "item:canvas"),
				registries,
			);
			expect(armed.mode).toMatchObject({
				kind: "draw",
				preset: { id: "canvas" },
			});

			const placed = dragCanvasOut(makeState());
			expect(placed.rootIds).toHaveLength(1);
			expect(placed.objects[placed.rootIds[0]]).toMatchObject({
				type: "canvas",
				cx: 100,
				cy: 100,
				width: 320,
				height: 200,
				doc: { version: 1, root: [] },
			});
			expect(placed.commitVersion).toBe(1);
		});

		it("gives each frame placed a document and a root of its own", () => {
			const once = dragCanvasOut(makeState());
			const [first, second] = nestedDocsOf(dragCanvasOut(once));
			expect(second).toEqual(first);
			expect(second).not.toBe(first);
			expect(second.root).not.toBe(first.root);
		});

		it("neither arms nor places anything once the person is inside a canvas object", () => {
			const inside = {
				...makeState(),
				enteredCanvas: {},
			} as CanvasControllerState;
			const clicked = StencilLibraryItemHandler.handle(
				inside,
				makeEvent("click", "item:canvas"),
				registries,
			);
			expect(clicked.mode.kind).toBe("normal");

			const dragged = dragCanvasOut(inside);
			expect(dragged.drag?.kind).toBe("inert");
			expect(dragged.rootIds).toEqual([]);
			expect(dragged.commitVersion).toBe(0);

			const rectArmed = StencilLibraryItemHandler.handle(
				inside,
				makeEvent("click", "item:rect"),
				registries,
			);
			expect(rectArmed.mode.kind).toBe("draw");
		});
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

	describe("finishes the path being drawn before it does anything else", () => {
		const drawingPathState = (): CanvasControllerState =>
			({
				...makeState(),
				mode: createTestPathDrawMode(),
				pathPreview: createTestPathPreview(),
			}) as CanvasControllerState;

		/** The polyline the path of createTestPathDrawMode places. */
		const expectPathPlaced = (next: CanvasControllerState) => {
			const placed = Object.values(next.objects).find(
				(object) => object.type === "polyline",
			) as (ObjectState & { points: unknown }) | undefined;
			expect(placed?.points).toEqual([
				{ x: 0, y: 0 },
				{ x: 100, y: 0 },
			]);
			expect(next.rootIds).toContain(placed?.id);
			expect(next.pathPreview).toBeNull();
			return placed;
		};

		it("on a click on the armed tool, which it leaves disarmed", () => {
			const state = drawingPathState();
			const next = StencilLibraryItemHandler.handle(
				state,
				makeEvent("click", "item:polyline"),
				registries,
			);
			const placed = expectPathPlaced(next);
			expect(next.mode.kind).toBe("normal");
			expect(next.selection.objectIds).toEqual([placed?.id]);
			expect(next.commitVersion).toBe(state.commitVersion + 1);
		});

		it("on a click arming another drawing tool", () => {
			const next = StencilLibraryItemHandler.handle(
				drawingPathState(),
				makeEvent("click", "item:polygon"),
				registries,
			);
			expectPathPlaced(next);
			expect(next.mode).toEqual({
				kind: "draw",
				preset: expect.objectContaining({ id: "polygon" }),
			});
			expect(next.selection.objectIds).toEqual([]);
		});

		it("on a click placing a non-drawable shape", () => {
			const next = StencilLibraryItemHandler.handle(
				drawingPathState(),
				makeEvent("click", "item:pin"),
				registries,
			);
			expectPathPlaced(next);
			expect(next.rootIds).toHaveLength(2);
			expect(next.mode.kind).toBe("normal");
		});

		it("on drag start, into the drag's snapshot as well", () => {
			const state = { ...drawingPathState(), drag: openedDrag };
			const next = StencilLibraryItemHandler.handle(
				state,
				{
					...makeEvent("click", "item:rect"),
					type: "dragStart",
				} as CanvasEvent,
				registries,
			);
			const placed = expectPathPlaced(next);
			expect(next.mode.kind).toBe("normal");
			expect(next.drag?.kind).toBe("stencil");
			expect(next.drag?.startSnapshot.objects[placed!.id]).toBe(placed);
		});
	});
});
