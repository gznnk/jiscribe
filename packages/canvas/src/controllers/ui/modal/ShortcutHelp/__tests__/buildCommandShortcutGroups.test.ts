import { afterEach, expect, it, vi } from "vitest";

import { defaultCanvasMessages } from "../../../../../foundation/i18n/CanvasMessages";
import { createTestRegistries } from "../../../../registries/createCanvasRegistries";
import { buildCommandShortcutGroups } from "../buildCommandShortcutGroups";

afterEach(() => {
	vi.unstubAllGlobals();
});

it("lists the canvas's commands that have a key, by category", () => {
	vi.stubGlobal("navigator", { platform: "Win32", userAgent: "Windows" });
	expect(
		buildCommandShortcutGroups(
			defaultCanvasMessages,
			"en",
			createTestRegistries().command,
		).map(({ title, entries }) => [
			title,
			...entries.map(({ label, tokens }) => `${label}: ${tokens.join(" ")}`),
		]),
	).toMatchInlineSnapshot(`
		[
		  [
		    "Edit",
		    "Finish Drawing: Enter",
		    "Remove Last Point: Backspace",
		    "Undo: Ctrl Z",
		    "Redo: Ctrl Shift Z",
		    "Copy: Ctrl C",
		    "Cut: Ctrl X",
		    "Paste: Ctrl V",
		    "Duplicate: Ctrl D",
		    "Delete: Delete",
		    "Start Text Editing: Enter",
		    "Commit Text Editing: Ctrl Enter",
		    "Bold: Ctrl B",
		    "Italic: Ctrl I",
		    "Underline: Ctrl U",
		    "Strikethrough: Ctrl Shift X",
		    "Inline code: Ctrl E",
		    "Highlight: Ctrl Shift H",
		    "Link: Ctrl K",
		    "Open Canvas: Enter",
		  ],
		  [
		    "Selection",
		    "Select All: Ctrl A",
		    "Deselect All: Ctrl Shift A",
		    "Escape Selection: Escape",
		    "Select Next Text Slot: Tab",
		    "Select Previous Text Slot: Shift Tab",
		  ],
		  [
		    "Arrange",
		    "Bring to Front: Ctrl }",
		    "Bring Forward: Ctrl ]",
		    "Send Backward: Ctrl [",
		    "Send to Back: Ctrl {",
		    "Move Up: ↑",
		    "Move Up (10px): Shift ↑",
		    "Move Down: ↓",
		    "Move Down (10px): Shift ↓",
		    "Move Left: ←",
		    "Move Left (10px): Shift ←",
		    "Move Right: →",
		    "Move Right (10px): Shift →",
		    "Group: Ctrl G",
		    "Ungroup: Ctrl Shift G",
		  ],
		  [
		    "View",
		    "Leave Canvas: Escape",
		    "Zoom In: Ctrl =",
		    "Zoom Out: Ctrl -",
		    "Zoom to Fit: Ctrl 0",
		    "Zoom to Selection: Ctrl 2",
		    "Keyboard Shortcuts: ?",
		  ],
		]
	`);
});
