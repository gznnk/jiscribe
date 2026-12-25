import { HIGHLIGHT_PRESET_COLORS } from "./highlightPresetColors";
import type { SelectionValue } from "./SelectionValue";
import type { CoreStyleIntent } from "./StyleIntent";

/** Whether every character read carries a highlight, of whichever color. */
const isHighlightedThroughout = (
	highlight: SelectionValue<string | undefined>,
): boolean => {
	switch (highlight.kind) {
		case "none":
			return false;
		case "single":
			return highlight.value !== undefined;
		case "mixed":
			return highlight.values.every((color) => color !== undefined);
	}
};

/**
 * The write that turns the highlight of the selected text on or off: off where all of it
 * carries one, the colors agreeing or not, otherwise all of it in one color.
 *
 * @param highlight - What the selection says about the highlight; `none` reads as off
 * @param lastHighlightColor - The color last picked, which is the one put on; null while
 *   none has been, for the first preset
 */
export const toggleHighlightIntent = (
	highlight: SelectionValue<string | undefined>,
	lastHighlightColor: string | null,
): CoreStyleIntent => ({
	kind: "highlight",
	color: isHighlightedThroughout(highlight)
		? undefined
		: (lastHighlightColor ?? HIGHLIGHT_PRESET_COLORS[0].value),
});
