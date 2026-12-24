import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import {
	applyActions,
	runCommands,
	testReducerRegistries,
} from "./support/dispatch";
import { rectDoc, twoRectsDoc } from "./support/fixtures";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { CanvasControllerState } from "../../CanvasTypes";
import { restoreHistorySnapshot } from "../../history/restoreHistorySnapshot";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import { readTextEditDraft } from "../../utils/uiState/readTextEditDraft";
import type { CanvasAction } from "../CanvasActions";

/**
 * Preview edits and selects nothing, whichever entry asks: the host's handle
 * reaches the reducer through SET_SELECTION and REVERT_HISTORY, which refuse
 * it there as the commands do. The host's `viewOnly` prop reaches it through
 * SET_HOST_VIEW_ONLY.
 */

/** rect-1 moved once (one undo entry), then the toggle's preview entered. */
const movedThenPreviewed = () => {
	const start = createTestState(twoRectsDoc, {
		selection: selectionOf(["rect-1"]),
	});
	const moved = runCommands(start, "move-right");
	const previewed = runCommands(moved, "togglePreview");
	return { start, moved, previewed };
};

describe("canvasReducer - preview", () => {
	it("refuses a host's SET_SELECTION", () => {
		const { previewed } = movedThenPreviewed();

		const next = applyActions(previewed, [
			{ type: "SET_SELECTION", ids: ["rect-1"] },
		]);

		expect(next).toBe(previewed);
	});

	it("refuses a host's REVERT_HISTORY", () => {
		const { start, previewed } = movedThenPreviewed();
		expect(previewed.history.past).toHaveLength(1);

		const next = applyActions(previewed, [
			{ type: "REVERT_HISTORY", entry: start.history.present.source },
		]);

		expect(next).toBe(previewed);
	});

	it("refuses undo", () => {
		const { previewed } = movedThenPreviewed();

		const next = runCommands(previewed, "undo");

		expect(next.objects).toBe(previewed.objects);
		expect(next.history.past).toHaveLength(1);
	});

	it("keeps preview across a history restore, as it keeps the chrome", () => {
		const { previewed } = movedThenPreviewed();
		const { past, present } = previewed.history;

		const restored = restoreHistorySnapshot(
			previewed,
			{ past: [], present: past[0], future: [present] },
			testReducerRegistries,
		);

		expect(restored.previewOwner).toBe("toggle");
	});
});

const setHostViewOnly = (isViewOnly: boolean): CanvasAction => ({
	type: "SET_HOST_VIEW_ONLY",
	isViewOnly,
});

/** rect-1 mid-edit on its body slot, the draft already typed into. */
const editingState = (): CanvasControllerState =>
	createTestState(twoRectsDoc, {
		selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
		mode: { kind: "textEdit", draft: { text: "typed" } },
	});

const bodyOf = (state: CanvasControllerState, id: string): unknown =>
	(state.objects[id] as unknown as { text?: { body?: { text?: unknown } } })
		.text?.body?.text;

describe("canvasReducer - SET_HOST_VIEW_ONLY", () => {
	it("enters the host's preview with the selection and menus closed", () => {
		const state = createTestState(twoRectsDoc, {
			selection: selectionOf(["rect-1"]),
			objectMenuOpenId: "fill",
			contextMenuPosition: { clientX: 10, clientY: 10 },
		});

		const next = applyActions(state, [setHostViewOnly(true)]);

		expect(next.previewOwner).toBe("host");
		expect(next.selection.objectIds).toEqual([]);
		expect(next.multiSelectGroup).toBeNull();
		expect(next.objectMenuOpenId).toBeNull();
		expect(next.contextMenuPosition).toBeNull();
		expect(next.mode.kind).toBe("normal");
	});

	it("commits an open text edit as one undo entry", () => {
		const state = editingState();

		const next = applyActions(state, [setHostViewOnly(true)]);

		expect(next.previewOwner).toBe("host");
		expect(bodyOf(next, "rect-1")).toBe("typed");
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.history.past).toHaveLength(1);
		expect(next.saveRequest.version).toBe(state.saveRequest.version + 1);
	});

	it("records nothing when there was nothing to commit", () => {
		const state = createTestState(twoRectsDoc, {
			selection: selectionOf(["rect-1"]),
		});

		const next = applyActions(state, [setHostViewOnly(true)]);

		expect(next.history).toBe(state.history);
		expect(next.commitVersion).toBe(state.commitVersion);
	});

	it("puts a half-moved shape back and records nothing when turned on mid-drag", () => {
		const startState = createTestState(twoRectsDoc, {
			selection: selectionOf(["rect-1"]),
		});
		const midMove: CanvasControllerState = {
			...startState,
			objects: {
				...startState.objects,
				"rect-1": {
					...startState.objects["rect-1"],
					x: 999,
				} as CanvasControllerState["objects"][string],
			},
			drag: {
				kind: "move",
				startSnapshot: { objects: startState.objects, multiSelectGroup: null },
			} as unknown as CanvasControllerState["drag"],
		};

		const next = applyActions(midMove, [setHostViewOnly(true)]);

		expect(next.objects["rect-1"]).toBe(startState.objects["rect-1"]);
		expect(next.drag).toBeNull();
		expect(next.history).toBe(midMove.history);
	});

	it("lowers isPressHeld when turned on with a press held", () => {
		const state = createTestState(twoRectsDoc, { isPressHeld: true });

		const next = applyActions(state, [setHostViewOnly(true)]);

		expect(next.isPressHeld).toBe(false);
	});

	it("lowers isPressHeld when turned off with a press held", () => {
		const hosted = applyActions(createTestState(twoRectsDoc), [
			setHostViewOnly(true),
		]);

		const next = applyActions({ ...hosted, isPressHeld: true }, [
			setHostViewOnly(false),
		]);

		expect(next.isPressHeld).toBe(false);
	});

	it("takes over a preview the toggle entered", () => {
		const { previewed } = movedThenPreviewed();

		const next = applyActions(previewed, [setHostViewOnly(true)]);

		expect(next.previewOwner).toBe("host");
	});

	it("returns to editing when turned off", () => {
		const hosted = applyActions(createTestState(twoRectsDoc), [
			setHostViewOnly(true),
		]);

		const next = applyActions(hosted, [setHostViewOnly(false)]);

		expect(next.previewOwner).toBeNull();
		expect(next.drag).toBeNull();
	});

	it("leaves a toggled preview alone when turned off", () => {
		const { previewed } = movedThenPreviewed();

		const next = applyActions(previewed, [setHostViewOnly(false)]);

		expect(next).toBe(previewed);
	});

	it("returns the same state when turned off while editing", () => {
		const state = createTestState(twoRectsDoc);

		const next = applyActions(state, [setHostViewOnly(false)]);

		expect(next).toBe(state);
	});

	it("returns the same state when turned on while the host already holds the preview", () => {
		const hosted = applyActions(createTestState(twoRectsDoc), [
			setHostViewOnly(true),
		]);

		const next = applyActions(hosted, [setHostViewOnly(true)]);

		expect(next).toBe(hosted);
	});

	it("refuses togglePreview while the host holds the preview", () => {
		const hosted = applyActions(createTestState(twoRectsDoc), [
			setHostViewOnly(true),
		]);

		const next = runCommands(hosted, "togglePreview");

		expect(next.previewOwner).toBe("host");
	});

	it("keeps the host's preview across a doc arriving from outside", () => {
		const hosted = applyActions(createTestState(twoRectsDoc), [
			setHostViewOnly(true),
		]);
		const movedDoc = {
			version: 1,
			root: [rectDoc("rect-1", 50, 0), rectDoc("rect-2", 100, 100)],
		} as unknown as CanvasDoc;
		const payload = canvasToState(
			movedDoc,
			testReducerRegistries.objectMapper,
			testReducerRegistries.objectContentResizer,
		);

		const synced = applyActions(hosted, [
			{ type: "SYNC_EXTERNAL", payload, doc: movedDoc },
		]);
		const loaded = applyActions(hosted, [
			{ type: "LOAD_DOCUMENT", payload, doc: movedDoc },
		]);

		expect(synced.previewOwner).toBe("host");
		expect(loaded.previewOwner).toBe("host");
	});
});
