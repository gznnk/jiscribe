import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../createCanvasRegistries";

describe("initializeCommands: the way back out of an opened canvas", () => {
	it("refuses a list that lets the person in and not back", () => {
		expect(() =>
			createCanvasRegistries({ commands: ["openCanvas", "escapeCanvas"] }),
		).toThrow('"closeCanvas"');
	});

	it.each([
		{ commands: undefined },
		{ commands: ["openCanvas", "closeCanvas"] },
		{ commands: ["undo", "redo"] },
	])("takes $commands", ({ commands }) => {
		expect(() => createCanvasRegistries({ commands })).not.toThrow();
	});
});
