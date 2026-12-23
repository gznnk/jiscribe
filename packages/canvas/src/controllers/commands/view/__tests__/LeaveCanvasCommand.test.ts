import { describe, expect, it } from "vitest";

import { createTestPathDrawMode } from "../../../__tests__/support/createTestPathDraw";
import type { CanvasControllerState } from "../../../CanvasTypes";
import {
	insideFrame,
	openedOn,
	outerDoc,
} from "../../../reducer/__tests__/support/nestedCanvas";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { EscapeCanvasCommand } from "../EscapeCanvasCommand";
import { LeaveCanvasCommand } from "../LeaveCanvasCommand";

const registries = createTestRegistries();

const inside = insideFrame();

/** What Escape has to deal with inside a canvas object before it leaves. */
const HELD_STATES: [string, CanvasControllerState][] = [
	["something is selected", { ...inside, selection: selectionOf(["inner-1"]) }],
	[
		"a drawing tool is armed",
		{
			...inside,
			mode: {
				kind: "draw",
				preset: { id: "rect", objectType: "rect" },
			} as CanvasControllerState["mode"],
		},
	],
	["a path is being placed", { ...inside, mode: createTestPathDrawMode() }],
	[
		"a text edit is open",
		{ ...inside, mode: { kind: "textEdit", draft: { text: "" } } },
	],
	[
		"a stencil popup is open",
		{ ...inside, stencilLibraryOpenCategory: "flowchart" },
	],
	["a modal is open", { ...inside, activeModal: "shortcutHelp" }],
	[
		"the context menu is open",
		{ ...inside, contextMenuPosition: { clientX: 0, clientY: 0 } },
	],
];

describe.each([
	["LeaveCanvasCommand", LeaveCanvasCommand],
	["EscapeCanvasCommand", EscapeCanvasCommand],
])("%s", (_, leavingCommand) => {
	it("asks to leave the canvas object being edited", () => {
		expect(leavingCommand.canExecute(inside, registries)).toBe(true);
		expect(
			leavingCommand.execute(inside, registries).pendingScopeChange,
		).toEqual({ kind: "leave" });
	});

	it("is unavailable outside a canvas object", () => {
		expect(leavingCommand.canExecute(openedOn(outerDoc()), registries)).toBe(
			false,
		);
	});
});

describe("leaving with something else open", () => {
	it.each(HELD_STATES)(
		"stays available to the button and waits on Escape while %s",
		(_, state) => {
			expect(LeaveCanvasCommand.canExecute(state, registries)).toBe(true);
			expect(EscapeCanvasCommand.canExecute(state, registries)).toBe(false);
		},
	);
});
