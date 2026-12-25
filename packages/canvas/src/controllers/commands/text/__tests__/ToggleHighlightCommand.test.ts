import type { CanvasDoc, TextSlotContent } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import type { TextSlots } from "../../../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import {
	connectorOf,
	slotPickOf,
	textRectOf,
} from "../../../style/__tests__/support/styleFixtures";
import { HIGHLIGHT_PRESET_COLORS } from "../../../style/highlightPresetColors";
import { readTextEditDraft } from "../../../utils/uiState/readTextEditDraft";
import { createCommandState } from "../../__tests__/support/createCommandState";
import { runCommand } from "../../__tests__/support/dispatch";
import { isToggleHighlightShortcut } from "../ToggleHighlightCommand";

const YELLOW = HIGHLIGHT_PRESET_COLORS[0].value;

const emptyDoc = { version: 1, root: [] } as unknown as CanvasDoc;

const stateOf = (
	text: TextSlotContent,
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState =>
	createCommandState(emptyDoc, {
		objects: { a: textRectOf("a", { body: { text } }) },
		selection: selectionOf(["a"]),
		...overrides,
	});

const textOf = (state: CanvasControllerState): unknown =>
	(state.objects.a as unknown as { text: TextSlots }).text.body.text;

describe("ToggleHighlightCommand", () => {
	it("highlights the whole text yellow while no color has been picked", () => {
		const next = runCommand(stateOf("hello"), "toggleHighlight");
		expect(HIGHLIGHT_PRESET_COLORS[0].name).toBe("Yellow");
		expect(textOf(next)).toEqual([{ text: "hello", highlight: YELLOW }]);
		expect(next.commitVersion).toBe(1);
	});

	it("highlights in the color last picked", () => {
		const next = runCommand(
			stateOf("hello", { lastHighlightColor: "#3b82f680" }),
			"toggleHighlight",
		);
		expect(textOf(next)).toEqual([{ text: "hello", highlight: "#3b82f680" }]);
	});

	it("takes the highlight off text highlighted throughout, its colors differing", () => {
		const next = runCommand(
			stateOf([
				{ text: "he", highlight: "#eab30880" },
				{ text: "llo", highlight: "#ff0000" },
			]),
			"toggleHighlight",
		);
		expect(textOf(next)).toBe("hello");
		expect(next.commitVersion).toBe(1);
	});

	it("highlights all of a text only part of which is, the part included", () => {
		const next = runCommand(
			stateOf([{ text: "he", highlight: "#ff0000" }, { text: "llo" }]),
			"toggleHighlight",
		);
		expect(textOf(next)).toEqual([{ text: "hello", highlight: YELLOW }]);
	});

	it("takes the selected stretch of an open editor alone, the draft following", () => {
		const next = runCommand(
			stateOf("hello", {
				selection: selectionOf(["a"], slotPickOf("body")),
				mode: {
					kind: "textEdit",
					draft: { text: "hello", selection: { start: 1, end: 3 } },
				},
			}),
			"toggleHighlight",
		);
		const text = [
			{ text: "h" },
			{ text: "el", highlight: YELLOW },
			{ text: "lo" },
		];
		expect(textOf(next)).toEqual(text);
		expect(readTextEditDraft(next)).toMatchObject({ text });
	});

	it("does nothing over text with no character, or none at all", () => {
		const blank = stateOf("");
		expect(runCommand(blank, "toggleHighlight")).toBe(blank);
		const unlabelled = createCommandState(emptyDoc, {
			objects: { c: connectorOf("c") },
			selection: selectionOf(["c"]),
		});
		expect(runCommand(unlabelled, "toggleHighlight")).toBe(unlabelled);
	});
});

describe("isToggleHighlightShortcut", () => {
	// The tests run outside a browser, so the platform reads as not a Mac.
	const keystroke = (code: string, shiftKey: boolean) => ({
		code,
		key: "",
		ctrlKey: true,
		metaKey: false,
		shiftKey,
		altKey: false,
	});

	it("takes Ctrl+Shift+H, and leaves Ctrl+H to the browser", () => {
		expect(isToggleHighlightShortcut(keystroke("KeyH", true))).toBe(true);
		expect(isToggleHighlightShortcut(keystroke("KeyH", false))).toBe(false);
	});
});
