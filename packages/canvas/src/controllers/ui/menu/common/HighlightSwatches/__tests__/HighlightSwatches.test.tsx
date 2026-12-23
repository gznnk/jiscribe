// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { HIGHLIGHT_PRESET_COLORS } from "../../../../../style/highlightPresetColors";
import type { SelectionValue } from "../../../../../style/SelectionValue";
import type { SelectionStyleReader } from "../../../SelectionStyleReaderContext";
import { SelectionStyleReaderContext } from "../../../SelectionStyleReaderContext";
import { HighlightSwatches } from "../HighlightSwatches";

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: ReturnType<typeof createRoot> | null = null;

/** Renders the swatches over a selection reading as `highlight`. */
const renderSwatches = (
	highlight: SelectionValue<string | undefined>,
): HTMLElement[] => {
	container = document.createElement("div");
	document.body.appendChild(container);
	root = createRoot(container);
	const mounted = root;
	act(() => {
		mounted.render(
			<SelectionStyleReaderContext.Provider
				value={(() => highlight) as unknown as SelectionStyleReader}
			>
				<HighlightSwatches swatchSize={20} />
			</SelectionStyleReaderContext.Provider>,
		);
	});
	return Array.from(container.querySelectorAll<HTMLElement>("[data-action]"));
};

/** The titles of the swatches marked as the one in place. */
const markedTitles = (swatches: readonly HTMLElement[]): string[] =>
	swatches
		.filter((swatch) => swatch.getAttribute("aria-current") === "true")
		.map((swatch) => swatch.title);

afterEach(() => {
	act(() => root?.unmount());
	container?.remove();
	container = null;
	root = null;
});

describe("HighlightSwatches", () => {
	it("offers the six colors, then taking the highlight off", () => {
		const swatches = renderSwatches({ kind: "single", value: undefined });
		expect(
			swatches.map((swatch) => [
				swatch.title,
				swatch.getAttribute("data-action"),
			]),
		).toEqual([
			["Yellow", "set:highlight:#eab30880"],
			["Green", "set:highlight:#22c55e80"],
			["Blue", "set:highlight:#3b82f680"],
			["Pink", "set:highlight:#ec489980"],
			["Orange", "set:highlight:#f9731680"],
			["Gray", "set:highlight:#6b728080"],
			["No highlight", "set:highlight:"],
		]);
	});

	it.each<[string, SelectionValue<string | undefined>, string[]]>([
		[
			"the color the whole selection is on",
			{ kind: "single", value: HIGHLIGHT_PRESET_COLORS[2].value },
			["Blue"],
		],
		[
			"that color written in capitals",
			{ kind: "single", value: HIGHLIGHT_PRESET_COLORS[2].value.toUpperCase() },
			["Blue"],
		],
		[
			"the way off where nothing is highlighted",
			{ kind: "single", value: undefined },
			["No highlight"],
		],
		[
			"nothing for a color not offered",
			{ kind: "single", value: "#ff0000" },
			[],
		],
		[
			"nothing while the selection disagrees",
			{
				kind: "mixed",
				values: [HIGHLIGHT_PRESET_COLORS[0].value, undefined],
			},
			[],
		],
	])("marks %s", (_case, highlight, titles) => {
		expect(markedTitles(renderSwatches(highlight))).toEqual(titles);
	});
});
