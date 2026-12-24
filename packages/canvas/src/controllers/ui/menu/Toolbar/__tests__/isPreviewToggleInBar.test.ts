import { describe, expect, it } from "vitest";

import { createCanvasRegistries } from "../../../../registries/createCanvasRegistries";
import {
	DEFAULT_TOOLBAR_SECTIONS,
	type ToolbarSection,
} from "../toolbarSections";
import { isPreviewToggleInBar } from "../utils/isPreviewToggleInBar";

const { command } = createCanvasRegistries();

describe("isPreviewToggleInBar", () => {
	it("is true for the default bar, which holds the toggle", () => {
		expect(isPreviewToggleInBar(DEFAULT_TOOLBAR_SECTIONS, command)).toBe(true);
	});

	it("is true for a host's bar holding the toggle in any section", () => {
		const sections: ToolbarSection[] = [
			{ id: "file", items: [{ type: "slot", id: "file", node: null }] },
			{ id: "view", align: "end", items: [{ type: "previewToggle" }] },
		];
		expect(isPreviewToggleInBar(sections, command)).toBe(true);
	});

	it("is false when no section holds the toggle", () => {
		const sections: ToolbarSection[] = [
			{ id: "file", items: [{ type: "slot", id: "file", node: null }] },
		];
		expect(isPreviewToggleInBar(sections, command)).toBe(false);
	});

	it("is false when togglePreview is not registered", () => {
		const { command: withoutTogglePreview } = createCanvasRegistries({
			commands: ["zoomToFit"],
		});
		expect(
			isPreviewToggleInBar(DEFAULT_TOOLBAR_SECTIONS, withoutTogglePreview),
		).toBe(false);
	});
});
