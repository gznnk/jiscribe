import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestState } from "../../../reducer/__tests__/support/createTestState";
import type { CanvasAction } from "../../../reducer/CanvasActions";
import { createCanvasReducer } from "../../../reducer/canvasReducer";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../selection/__tests__/support/textSlotPartSelection";
import { readTextEditDraft } from "../../../utils/uiState/readTextEditDraft";
import { TogglePreviewCommand } from "../TogglePreviewCommand";
import { enterPreview, leavePreview } from "../utils/previewTransitions";

const registries = createTestRegistries();
const canvasReducer = createCanvasReducer(registries);

const doc = {
	version: 1,
	root: [
		{ id: "text-1", type: "text", x: 100, y: 60, text: "hi", fontSize: 16 },
		{ id: "rect-1", type: "rect", x: 300, y: 60, width: 80, height: 40 },
	],
} as unknown as CanvasDoc;

const TOGGLE: CanvasAction = {
	type: "COMMAND",
	commandId: TogglePreviewCommand.id,
};

/** Editing text-1 with a draft, the context menu and a flyout open, the chrome expanded with one panel. */
const busyEditingState = (): CanvasControllerState =>
	createTestState(doc, {
		selection: selectionOf(["text-1"], textSlotPartSelection("body")),
		mode: { kind: "textEdit", draft: { text: "hello" } },
		contextMenuPosition: { clientX: 10, clientY: 10 },
		objectMenuOpenId: "fill",
		stencilLibraryOpenCategory: "flowchart",
		isOtherShapesPopoverOpen: true,
		isChromeExpanded: true,
		stencilLibraryPanel: { isOpen: true, collapsedSectionIds: [] },
		propertyPanel: { isOpen: false, collapsedSectionIds: ["style"] },
	} as Partial<CanvasControllerState>);

/** A move drag of rect-1 halfway through: its frames are written straight into the objects. */
const midMoveState = (): CanvasControllerState => {
	const startState = createTestState(doc, {
		selection: selectionOf(["rect-1"]),
	});
	const movedRect = { ...startState.objects["rect-1"], x: 999 };
	return {
		...startState,
		objects: { ...startState.objects, "rect-1": movedRect },
		drag: {
			kind: "move",
			startSnapshot: {
				objects: startState.objects,
				multiSelectGroup: null,
			},
		} as unknown as CanvasControllerState["drag"],
	};
};

describe("TogglePreviewCommand", () => {
	describe("entering", () => {
		it("commits the open text edit as one undo entry", () => {
			const start = busyEditingState();
			const next = canvasReducer(start, TOGGLE);

			expect(next.previewOwner).toBe("toggle");
			expect(readTextEditDraft(next)).toBeNull();
			expect(next.commitVersion).toBe(start.commitVersion + 1);
			expect(next.history.past).toHaveLength(start.history.past.length + 1);
		});

		it("drops the selection and closes every menu and picker", () => {
			const next = canvasReducer(busyEditingState(), TOGGLE);

			expect(next.selection.objectIds).toEqual([]);
			expect(next.selection.part).toBeNull();
			expect(next.multiSelectGroup).toBeNull();
			expect(next.selectionPolyRotation).toBeNull();
			expect(next.contextMenuPosition).toBeNull();
			expect(next.objectMenuOpenId).toBeNull();
			expect(next.stencilLibraryOpenCategory).toBeNull();
			expect(next.isOtherShapesPopoverOpen).toBe(false);
		});

		it("disarms an armed drawing tool", () => {
			const start = createTestState(doc, {
				mode: {
					kind: "draw",
					preset: { objectType: "rect" },
				} as unknown as CanvasControllerState["mode"],
			});
			const next = canvasReducer(start, TOGGLE);

			expect(next.mode.kind).toBe("normal");
			expect(next.commitVersion).toBe(start.commitVersion);
		});

		it("lowers a request for the link field's focus, which nothing in preview answers", () => {
			const start = createTestState(doc, {
				selection: selectionOf(["text-1"]),
				linkFieldFocusRequest: selectionOf(["text-1"]),
			});

			expect(
				enterPreview(start, registries, "toggle").linkFieldFocusRequest,
			).toBeNull();
		});

		it("leaves an open modal open", () => {
			const start = createTestState(doc, { activeModal: "shortcutHelp" });

			expect(canvasReducer(start, TOGGLE).activeModal).toBe("shortcutHelp");
		});
	});

	describe("leaving", () => {
		it("brings the chrome back in the form it was entered from", () => {
			const start = busyEditingState();
			const entered = canvasReducer(start, TOGGLE);
			const left = canvasReducer(entered, TOGGLE);

			expect(left.previewOwner).toBeNull();
			expect(left.isChromeExpanded).toBe(start.isChromeExpanded);
			expect(left.stencilLibraryPanel).toEqual(start.stencilLibraryPanel);
			expect(left.propertyPanel).toEqual(start.propertyPanel);
			// Entering never touched them either.
			expect(entered.isChromeExpanded).toBe(start.isChromeExpanded);
			expect(entered.stencilLibraryPanel).toEqual(start.stencilLibraryPanel);
			expect(entered.propertyPanel).toEqual(start.propertyPanel);
		});

		it("records nothing", () => {
			const entered = canvasReducer(createTestState(doc), TOGGLE);
			const left = canvasReducer(entered, TOGGLE);

			expect(left.commitVersion).toBe(entered.commitVersion);
			expect(left.history).toBe(entered.history);
		});
	});

	describe("canExecute", () => {
		it("holds while editing and in the toggle's own preview", () => {
			expect(
				TogglePreviewCommand.canExecute(createTestState(doc), registries),
			).toBe(true);
			expect(
				TogglePreviewCommand.canExecute(
					createTestState(doc, { previewOwner: "toggle" }),
					registries,
				),
			).toBe(true);
		});

		it("does not hold in the host's preview, which only the host can end", () => {
			const start = createTestState(doc, { previewOwner: "host" });

			expect(TogglePreviewCommand.canExecute(start, registries)).toBe(false);
			expect(canvasReducer(start, TOGGLE)).toBe(start);
		});

		it("does not hold while a drag is under way", () => {
			expect(TogglePreviewCommand.canExecute(midMoveState(), registries)).toBe(
				false,
			);
		});
	});
});

describe("enterPreview / leavePreview", () => {
	it("puts a half-moved shape back where the drag started and drops the drag", () => {
		const start = midMoveState();
		const next = enterPreview(start, registries, "host");

		expect(next.objects["rect-1"]).toBe(
			start.drag?.startSnapshot.objects["rect-1"],
		);
		expect(next.drag).toBeNull();
		expect(next.previewOwner).toBe("host");
	});

	it("drops the angle the selected polygon's frame was turned to", () => {
		const start = createTestState(doc, {
			selection: selectionOf(["rect-1"]),
			selectionPolyRotation: { objectId: "rect-1", rotation: 30 },
		});

		expect(
			enterPreview(start, registries, "toggle").selectionPolyRotation,
		).toBeNull();
	});

	it("overwrites the toggle's owner with the host's", () => {
		const start = createTestState(doc, { previewOwner: "toggle" });

		expect(enterPreview(start, registries, "host").previewOwner).toBe("host");
	});

	it("leaving drops a pan no dragEnd will close", () => {
		const start = createTestState(doc, {
			previewOwner: "toggle",
			drag: { kind: "pan" } as unknown as CanvasControllerState["drag"],
		});
		const next = leavePreview(start);

		expect(next.previewOwner).toBeNull();
		expect(next.drag).toBeNull();
	});
});
