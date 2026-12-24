import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../createCanvasRegistries";

describe("initializeCommands: the way back out of an opened canvas", () => {
	it("refuses a list that lets the person in and not back", () => {
		expect(() =>
			createCanvasRegistries({ commands: ["enterCanvas", "escapeCanvas"] }),
		).toThrow('"leaveCanvas"');
	});

	it.each([
		{ commands: undefined },
		{ commands: ["enterCanvas", "leaveCanvas"] },
		{ commands: ["undo", "redo"] },
	])("takes $commands", ({ commands }) => {
		expect(() => createCanvasRegistries({ commands })).not.toThrow();
	});
});
