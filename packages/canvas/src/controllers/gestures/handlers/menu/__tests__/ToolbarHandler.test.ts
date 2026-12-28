import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { ToolbarHandler } from "../ToolbarHandler";

const registries = createTestRegistries();

const makeState = (): CanvasControllerState =>
	({
		registries,
		objects: {},
		rootIds: [],
		selection: selectionOf([]),
		multiSelectGroup: null,
		mode: { kind: "normal" },
		contextMenuPosition: { x: 1, y: 1 },
		stencilLibraryOpenCategory: "flowchart",
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
	}) as unknown as CanvasControllerState;

const makeEvent = (
	type: "pressed" | "click" | "doubleClick",
	targetId: string,
	targetAction?: string,
	targetKind = "menu",
): CanvasEvent =>
	({
		type,
		targetKind,
		targetId,
		targetAction,
		button: 0,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

describe("ToolbarHandler", () => {
	describe("supports", () => {
		it("accepts only (kind=menu, id=toolbar, stencil-bar, preview-exit or close-canvas)", () => {
			expect(ToolbarHandler.supports(makeEvent("click", "stencil-bar"))).toBe(
				true,
			);
			expect(
				ToolbarHandler.supports(
					makeEvent("click", "preview-exit", "command:togglePreview"),
				),
			).toBe(true);
			expect(
				ToolbarHandler.supports(
					makeEvent("click", "close-canvas", "command:closeCanvas"),
				),
			).toBe(true);
			expect(
				ToolbarHandler.supports(
					makeEvent("click", "toolbar", "command:zoomIn"),
				),
			).toBe(true);
			expect(
				ToolbarHandler.supports(
					makeEvent("click", "object-menu", "command:zoomIn"),
				),
			).toBe(false);
			expect(
				ToolbarHandler.supports(
					makeEvent("click", "toolbar", "command:zoomIn", "control"),
				),
			).toBe(false);
		});
	});

	it("a click on a command button executes the command", () => {
		const next = ToolbarHandler.handle(
			makeState(),
			makeEvent("click", "toolbar", "command:zoomIn"),
			registries,
		);
		expect(next.viewport.zoom).toBeGreaterThan(1);
	});

	it("a doubleClick also executes (rapid tapping = execute every time)", () => {
		// The recognizer turns the second rapid tap on the same button into a
		// doubleClick; repeat commands have no double-click-specific meaning,
		// so the handler must treat both events equivalently.
		const next = ToolbarHandler.handle(
			makeState(),
			makeEvent("doubleClick", "toolbar", "command:zoomIn"),
			registries,
		);
		expect(next.viewport.zoom).toBeGreaterThan(1);
	});

	it("a pressed closes the context menu without executing", () => {
		const next = ToolbarHandler.handle(
			makeState(),
			makeEvent("pressed", "toolbar", "command:zoomIn"),
			registries,
		);
		expect(next.contextMenuPosition).toBeNull();
		expect(next.viewport.zoom).toBe(1);
	});

	it("a pressed on the bar's empty area (no targetAction) closes the category flyout", () => {
		const next = ToolbarHandler.handle(
			makeState(),
			makeEvent("pressed", "toolbar"),
			registries,
		);
		expect(next.stencilLibraryOpenCategory).toBeNull();
		expect(next.viewport.zoom).toBe(1);
	});

	it.each(["click", "doubleClick"] as const)(
		"a %s on the preview's exit leaves the preview",
		(type) => {
			const next = ToolbarHandler.handle(
				{ ...makeState(), previewOwner: "toggle", drag: null },
				makeEvent(type, "preview-exit", "command:togglePreview"),
				registries,
			);
			expect(next.previewOwner).toBeNull();
		},
	);

	it.each(["click", "doubleClick"] as const)(
		"a %s on an opened canvas's floating button asks to go back",
		(type) => {
			const next = ToolbarHandler.handle(
				{
					...makeState(),
					isOpenedCanvas: true,
					drag: null,
					pendingBusyCommandId: null,
				},
				makeEvent(type, "close-canvas", "command:closeCanvas"),
				registries,
			);
			expect(next.crossDocumentRequest).toEqual({ kind: "closeCanvas" });
		},
	);

	describe("on the stencil bar", () => {
		it("a pressed on its empty area closes the context menu, the category flyout and the Other shapes popover", () => {
			const next = ToolbarHandler.handle(
				{ ...makeState(), isOtherShapesPopoverOpen: true },
				makeEvent("pressed", "stencil-bar"),
				registries,
			);
			expect(next.contextMenuPosition).toBeNull();
			expect(next.stencilLibraryOpenCategory).toBeNull();
			expect(next.isOtherShapesPopoverOpen).toBe(false);
		});

		it.each(["click", "doubleClick"] as const)(
			"a %s on its empty area changes nothing",
			(type) => {
				const state = makeState();
				const next = ToolbarHandler.handle(
					state,
					makeEvent(type, "stencil-bar"),
					registries,
				);
				expect(next).toBe(state);
			},
		);
	});
});
