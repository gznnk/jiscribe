import { describe, expect, it } from "vitest";

import { HIGHLIGHT_PRESET_COLORS } from "../highlightPresetColors";
import type { SelectionValue } from "../SelectionValue";
import { toggleHighlightIntent } from "../toggleHighlightIntent";

describe("toggleHighlightIntent", () => {
	it.each([
		[{ kind: "none" }, "#111111"],
		[{ kind: "single", value: undefined }, "#111111"],
		[{ kind: "single", value: "#222222" }, undefined],
		[{ kind: "mixed", values: ["#222222", undefined] }, "#111111"],
		[{ kind: "mixed", values: ["#222222", "#333333"] }, undefined],
	] as [SelectionValue<string | undefined>, string | undefined][])(
		"writes for %j the color %s",
		(highlight, color) => {
			expect(toggleHighlightIntent(highlight, "#111111")).toEqual({
				kind: "highlight",
				color,
			});
		},
	);

	it("puts on the first preset while no color has been picked", () => {
		expect(toggleHighlightIntent({ kind: "none" }, null)).toEqual({
			kind: "highlight",
			color: HIGHLIGHT_PRESET_COLORS[0].value,
		});
	});
});
