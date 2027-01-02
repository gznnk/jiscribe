import { describe, expect, it } from "vitest";

import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { initializeCommands } from "../../../registries/initializeCommands";
import { createCommandState } from "../../__tests__/support/createCommandState";
import { twoRectsWithConnectorDoc } from "../../__tests__/support/fixtures";
import type { ExecutableCommand } from "../../CommandTypes";
import { isCommandRunnable } from "../isCommandRunnable";

/** A plugin's command with no category, which preview refuses with the edits. */
const UNCATEGORIZED_COMMAND: ExecutableCommand = {
	id: "plugin.uncategorized",
	label: "Uncategorized",
	canExecute: () => true,
	execute: (state) => state,
};

const registries = createTestRegistries();
initializeCommands(registries, undefined, [
	{ id: "preview-plugin", commands: [UNCATEGORIZED_COMMAND] },
]);

const editingState = createCommandState(twoRectsWithConnectorDoc);
const previewState = createCommandState(twoRectsWithConnectorDoc, {
	previewOwner: "toggle",
});

const isRunnable = (state: typeof editingState, commandId: string): boolean => {
	const command = registries.command.get(commandId);
	if (command === undefined) {
		throw new Error(`not registered: ${commandId}`);
	}
	return isCommandRunnable(state, command, registries);
};

describe("isCommandRunnable - preview", () => {
	it.each(["zoomIn", "zoomOut", "resetZoom", "zoomToFit", "togglePreview"])(
		"runs the view command %s",
		(commandId) => {
			expect(isRunnable(previewState, commandId)).toBe(true);
		},
	);

	it.each(["selectAll", UNCATEGORIZED_COMMAND.id])(
		"refuses %s, which runs while editing",
		(commandId) => {
			expect(isRunnable(editingState, commandId)).toBe(true);
			expect(isRunnable(previewState, commandId)).toBe(false);
		},
	);

	it.each(["toggleSidebars", "toggleStencilLibrary", "togglePropertyPanel"])(
		"refuses %s, a view command moving the chrome preview hides",
		(commandId) => {
			expect(isRunnable(editingState, commandId)).toBe(true);
			expect(isRunnable(previewState, commandId)).toBe(false);
		},
	);
});
