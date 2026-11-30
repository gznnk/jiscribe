import { RectFeatures } from "@jiscribe/doc/model/objects/primitives/rect/RectDoc";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../../CanvasTypes";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../selection/__tests__/support/selectionOf";
import { vertexPartSelection } from "../../../../selection/__tests__/support/vertexPartSelection";
import type { CanvasEvent } from "../../../registry/GestureHandlerTypes";
import { ObjectMenuHandler } from "../ObjectMenuHandler";

const registries = createTestRegistries();

const makeRect = (id: string): ObjectState =>
	({
		id,
		type: "rect",
		features: RectFeatures,
		cx: 0,
		cy: 0,
		width: 100,
		height: 50,
		fill: "#ffffff",
		strokeWidth: 1,
	}) as unknown as ObjectState;

const makeState = (): CanvasControllerState =>
	({
		registries,
		objects: { "rect-1": makeRect("rect-1") },
		rootIds: ["rect-1"],
		selection: selectionOf(["rect-1"], vertexPartSelection(0)),
		multiSelectGroup: null,
		mode: { kind: "normal" },
		objectMenuOpenId: null,
		contextMenuPosition: { x: 1, y: 1 },
		commitVersion: 5,
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
	}) as unknown as CanvasControllerState;

const makeEvent = (
	type: "pressed" | "click" | "doubleClick" | "dragStart" | "drag" | "dragEnd",
	targetAction: string | undefined,
	inputValue?: string,
	targetKind = "menu",
	targetId = "object-menu",
): CanvasEvent =>
	({
		type,
		targetKind,
		targetId,
		targetAction,
		inputValue,
		button: 0,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

const fillOf = (state: CanvasControllerState) =>
	(state.objects["rect-1"] as unknown as { fill: string }).fill;

describe("ObjectMenuHandler", () => {
	describe("supports", () => {
		it("accepts only (kind=menu, id=object-menu)", () => {
			expect(
				ObjectMenuHandler.supports(
					makeEvent("click", "set:fill:#dc2626"),
					makeState(),
				),
			).toBe(true);
			expect(
				ObjectMenuHandler.supports(
					makeEvent("click", "set:fill:#dc2626", undefined, "menu", "toolbar"),
					makeState(),
				),
			).toBe(false);
			expect(
				ObjectMenuHandler.supports(
					makeEvent("click", "set:fill:#dc2626", undefined, "control"),
					makeState(),
				),
			).toBe(false);
		});
	});

	describe("set:{property}:{value}", () => {
		it("updates the selected object's property, bumps commitVersion, and keeps the part selection", () => {
			const next = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("click", "set:fill:#dc2626"),
				registries,
			);
			expect(fillOf(next)).toBe("#dc2626");
			expect(next.commitVersion).toBe(6);
			// Styling renumbers nothing, so what is picked below the object stays picked.
			expect(next.selection.part).toEqual(vertexPartSelection(0));
		});

		it("a doubleClick activates like a click (a rapid second press of a value-dependent toggle, e.g. bold → normal, arrives as doubleClick)", () => {
			const next = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("doubleClick", "set:fill:#dc2626"),
				registries,
			);
			expect(fillOf(next)).toBe("#dc2626");
			expect(next.commitVersion).toBe(6);
		});
	});

	describe("toggle:{sectionId}", () => {
		it("opens the section, and toggles it closed on the second click", () => {
			const opened = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("click", "toggle:bg-color"),
				registries,
			);
			expect(opened.objectMenuOpenId).toBe("bg-color");

			const closed = ObjectMenuHandler.handle(
				opened,
				makeEvent("click", "toggle:bg-color"),
				registries,
			);
			expect(closed.objectMenuOpenId).toBeNull();
		});
	});

	describe("slider:{property}", () => {
		it("a drag updates the property in real time without bumping commitVersion", () => {
			const next = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("drag", "slider:strokeWidth", "4"),
				registries,
			);
			expect(
				(next.objects["rect-1"] as unknown as { strokeWidth: number })
					.strokeWidth,
			).toBe(4);
			expect(next.commitVersion).toBe(5);
			// Styling renumbers nothing, so what is picked below the object stays picked.
			expect(next.selection.part).toEqual(vertexPartSelection(0));
		});

		it("a dragEnd commits the final value (commitVersion bumped)", () => {
			const next = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("dragEnd", "slider:strokeWidth", "6"),
				registries,
			);
			expect(
				(next.objects["rect-1"] as unknown as { strokeWidth: number })
					.strokeWidth,
			).toBe(6);
			expect(next.commitVersion).toBe(6);
		});

		it("a click on the track commits the value the native jump produced (#248)", () => {
			const next = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("click", "slider:strokeWidth", "7"),
				registries,
			);
			expect(
				(next.objects["rect-1"] as unknown as { strokeWidth: number })
					.strokeWidth,
			).toBe(7);
			expect(next.commitVersion).toBe(6);
			// Styling renumbers nothing, so what is picked below the object stays picked.
			expect(next.selection.part).toEqual(vertexPartSelection(0));
		});

		it("a doubleClick on the track commits like a click (two rapid track clicks pair up)", () => {
			const next = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("doubleClick", "slider:strokeWidth", "9"),
				registries,
			);
			expect(
				(next.objects["rect-1"] as unknown as { strokeWidth: number })
					.strokeWidth,
			).toBe(9);
			expect(next.commitVersion).toBe(6);
		});

		it("a pressed previews the native jump value without bumping commitVersion", () => {
			const next = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("pressed", "slider:strokeWidth", "7"),
				registries,
			);
			expect(
				(next.objects["rect-1"] as unknown as { strokeWidth: number })
					.strokeWidth,
			).toBe(7);
			expect(next.commitVersion).toBe(5);
			expect(next.contextMenuPosition).toBeNull();
		});

		it("a dragStart previews the value reached under the drag slop", () => {
			const next = ObjectMenuHandler.handle(
				makeState(),
				makeEvent("dragStart", "slider:strokeWidth", "8"),
				registries,
			);
			expect(
				(next.objects["rect-1"] as unknown as { strokeWidth: number })
					.strokeWidth,
			).toBe(8);
			expect(next.commitVersion).toBe(5);
		});
	});

	describe("menu chrome (no action)", () => {
		it("a pressed closes the context menu and the Other shapes popover; a click does nothing", () => {
			const pressed = ObjectMenuHandler.handle(
				{ ...makeState(), isOtherShapesPopoverOpen: true },
				makeEvent("pressed", undefined),
				registries,
			);
			expect(pressed.contextMenuPosition).toBeNull();
			expect(pressed.isOtherShapesPopoverOpen).toBe(false);
			expect(pressed.selection.objectIds).toEqual(["rect-1"]);

			const state = makeState();
			const clicked = ObjectMenuHandler.handle(
				state,
				makeEvent("click", undefined),
				registries,
			);
			expect(clicked.objects).toBe(state.objects);
			expect(clicked.commitVersion).toBe(5);
		});
	});
});
