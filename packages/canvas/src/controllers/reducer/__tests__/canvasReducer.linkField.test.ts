import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { applyActions, command, runCommands } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import type { CanvasControllerState } from "../../CanvasTypes";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import type { CanvasSelection } from "../../selection/CanvasSelection";
import type { CanvasAction } from "../CanvasActions";

/**
 * The request for the link field's focus is spent once: by the field that takes
 * it, or by the selection it was made for going away. A request left standing
 * would hand the focus to whichever field shows up next.
 */

const doc = {
	version: 1,
	root: [
		{ ...(rectDoc("rect-1", 0, 0) as object), text: "hello" },
		{ ...(rectDoc("rect-2", 100, 100) as object), text: "world" },
	],
} as unknown as CanvasDoc;

const requestedState = (
	selection: CanvasSelection = selectionOf(["rect-1"]),
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState => {
	const requested = applyActions(
		createTestState(doc, { selection, ...overrides }),
		[command("editLink")],
	);
	expect(requested.linkFieldFocusRequest).toEqual(selection);
	return requested;
};

describe("canvasReducer - the link field's focus request", () => {
	it("LINK_FIELD_FOCUSED lowers it and changes nothing else", () => {
		const requested = requestedState();
		const next = applyActions(requested, [{ type: "LINK_FIELD_FOCUSED" }]);
		expect(next).toEqual({ ...requested, linkFieldFocusRequest: null });
		expect(applyActions(next, [{ type: "LINK_FIELD_FOCUSED" }])).toBe(next);
	});

	it.each<[string, CanvasAction]>([
		["another object is selected", { type: "SET_SELECTION", ids: ["rect-2"] }],
		[
			"the selection grows",
			{ type: "SET_SELECTION", ids: ["rect-1", "rect-2"] },
		],
		["the canvas enters preview", command("togglePreview")],
		[
			"the host turns view only",
			{ type: "SET_HOST_VIEW_ONLY", isViewOnly: true },
		],
		["the selected object is deleted", command("delete")],
	])("is lowered as %s", (_case, action) => {
		expect(
			applyActions(requestedState(), [action]).linkFieldFocusRequest,
		).toBeNull();
	});

	it("is lowered as the text edit it was made in ends", () => {
		const requested = requestedState(
			selectionOf(["rect-1"], textSlotPartSelection("body")),
			{ mode: { kind: "textEdit", draft: { text: "hello" } } },
		);
		const next = applyActions(requested, [
			{ type: "END_TEXT_EDIT", commit: true },
			{ type: "SET_SELECTION", ids: ["rect-1"] },
		]);
		expect(next.selection.part).toBeNull();
		expect(next.linkFieldFocusRequest).toBeNull();
	});

	it("stands while the selection only moves, or is restated", () => {
		const requested = requestedState();
		expect(
			runCommands(requested, "move-right").linkFieldFocusRequest,
		).not.toBeNull();
		expect(
			applyActions(requested, [{ type: "SET_SELECTION", ids: ["rect-1"] }])
				.linkFieldFocusRequest,
		).not.toBeNull();
	});
});

describe("canvasReducer - CLOSE_OBJECT_MENU_SECTION", () => {
	it("closes the open section and changes nothing else", () => {
		const opened = createTestState(doc, {
			selection: selectionOf(["rect-1"]),
			objectMenuOpenId: "link",
		});
		const next = applyActions(opened, [{ type: "CLOSE_OBJECT_MENU_SECTION" }]);
		expect(next).toEqual({ ...opened, objectMenuOpenId: null });
	});

	it("returns the same state when none is open", () => {
		const state = createTestState(doc);
		expect(applyActions(state, [{ type: "CLOSE_OBJECT_MENU_SECTION" }])).toBe(
			state,
		);
	});
});
