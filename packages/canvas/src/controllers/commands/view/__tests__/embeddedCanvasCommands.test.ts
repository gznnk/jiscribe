import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestPathDrawMode } from "../../../__tests__/support/createTestPathDraw";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../selection/__tests__/support/textSlotPartSelection";
import { createCommandState } from "../../__tests__/support/createCommandState";
import { CloseCanvasCommand } from "../CloseCanvasCommand";
import { EscapeCanvasCommand } from "../EscapeCanvasCommand";
import { OpenCanvasCommand } from "../OpenCanvasCommand";

/**
 * When a `canvas` object can be opened and left. The states a person can be in the
 * middle of matter most: each of these screens takes the whole canvas over, so what
 * is refused here would be lost on the screen left behind.
 */

const registries = createTestRegistries();

const doc = {
	version: 1,
	root: [
		{ id: "rect-1", type: "rect", x: 0, y: 0, width: 40, height: 40 },
		{
			id: "frame",
			type: "canvas",
			x: 100,
			y: 0,
			width: 200,
			height: 100,
			doc: { version: 1, root: [] },
		},
	],
} as unknown as CanvasDoc;

const dragging = { kind: "move" } as unknown as CanvasControllerState["drag"];

const midway: [string, Partial<CanvasControllerState>][] = [
	["a drag", { drag: dragging }],
	["a path being placed", { mode: createTestPathDrawMode() }],
	["preview", { previewOwner: "toggle" }],
	["an open modal", { activeModal: "shortcutHelp" }],
	["an open context menu", { contextMenuPosition: { clientX: 1, clientY: 1 } }],
];

describe("OpenCanvasCommand", () => {
	const frameSelected = (overrides: Partial<CanvasControllerState> = {}) =>
		createCommandState(doc, {
			selection: selectionOf(["frame"]),
			...overrides,
		});

	it("asks for the selected canvas object to be opened", () => {
		const state = frameSelected();
		expect(OpenCanvasCommand.canExecute(state, registries)).toBe(true);
		expect(
			OpenCanvasCommand.execute(state, registries).crossDocumentRequest,
		).toEqual({
			kind: "openCanvas",
			canvasId: "frame",
		});
	});

	it("opens one inside an opened canvas as well", () => {
		expect(
			OpenCanvasCommand.canExecute(
				frameSelected({ isOpenedCanvas: true }),
				registries,
			),
		).toBe(true);
	});

	it.each([
		["nothing", []],
		["another shape", ["rect-1"]],
		["more than the canvas object", ["frame", "rect-1"]],
	])("is refused with %s selected", (_label, ids) => {
		const state = frameSelected({ selection: selectionOf(ids) });
		expect(OpenCanvasCommand.canExecute(state, registries)).toBe(false);
	});

	it.each([
		...midway,
		["a command waiting to run", { pendingBusyCommandId: "autoLayout" }],
	] as [string, Partial<CanvasControllerState>][])(
		"is refused during %s",
		(_label, overrides) => {
			expect(
				OpenCanvasCommand.canExecute(frameSelected(overrides), registries),
			).toBe(false);
		},
	);
});

describe("CloseCanvasCommand", () => {
	it("is there in an opened canvas alone, whatever is selected or previewed", () => {
		const opened = { isOpenedCanvas: true, selection: selectionOf(["rect-1"]) };
		expect(
			CloseCanvasCommand.canExecute(createCommandState(doc), registries),
		).toBe(false);
		expect(
			CloseCanvasCommand.canExecute(
				createCommandState(doc, opened),
				registries,
			),
		).toBe(true);
		expect(
			CloseCanvasCommand.canExecute(
				createCommandState(doc, { ...opened, previewOwner: "toggle" }),
				registries,
			),
		).toBe(true);
	});

	it("commits a text being typed on the way out", () => {
		const editing = createCommandState(doc, {
			isOpenedCanvas: true,
			selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
			mode: { kind: "textEdit", draft: { text: "typed" } },
		});
		const closed = CloseCanvasCommand.execute(editing, registries);
		expect(closed.crossDocumentRequest).toEqual({ kind: "closeCanvas" });
		expect(closed.mode.kind).toBe("normal");
		expect(closed.commitVersion).toBe(editing.commitVersion + 1);
		expect(JSON.stringify(closed.objects["rect-1"])).toContain("typed");
	});
});

describe("EscapeCanvasCommand", () => {
	const opened = (overrides: Partial<CanvasControllerState> = {}) =>
		createCommandState(doc, { isOpenedCanvas: true, ...overrides });

	it("leaves an opened canvas once nothing in it claims the key", () => {
		expect(EscapeCanvasCommand.canExecute(opened(), registries)).toBe(true);
		expect(
			EscapeCanvasCommand.execute(opened(), registries).crossDocumentRequest,
		).toEqual({ kind: "closeCanvas" });
	});

	it("does nothing on the main document", () => {
		expect(
			EscapeCanvasCommand.canExecute(createCommandState(doc), registries),
		).toBe(false);
	});

	it.each([
		...midway,
		["a selection", { selection: selectionOf(["rect-1"]) }],
		["a press being held", { isPressHeld: true }],
		[
			"a text edit",
			{
				selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
				mode: { kind: "textEdit", draft: { text: "" } },
			},
		],
	] as [string, Partial<CanvasControllerState>][])(
		"stands back for %s",
		(_label, overrides) => {
			expect(
				EscapeCanvasCommand.canExecute(opened(overrides), registries),
			).toBe(false);
		},
	);
});
