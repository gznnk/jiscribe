import type { TextRunStyle } from "@jiscribe/doc";
import { resolveRunFontFamily } from "@jiscribe/doc";

import { resolveAutoColor } from "./resolveAutoColor";

/** The ground inline code is drawn on: a tint of the text's own color, so it shows on any fill. */
const INLINE_CODE_GROUND = "color-mix(in srgb, currentColor 10%, transparent)";

/** How far the corners of inline code's ground are rounded, in local px. */
export const INLINE_CODE_CORNER_RADIUS = 3;

/** The inline CSS one run is drawn with; a field left `undefined` is inherited from the box around the run. */
export type TextRunCss = {
	color?: string;
	/** With its unit (`"24px"`), for the DOM's own `style` as for React's. */
	fontSize?: string;
	fontFamily?: string;
	fontWeight?: string;
	fontStyle?: string;
	textDecoration?: string;
	backgroundColor?: string;
	borderRadius?: string;
	/** `"clone"` where the ground is rounded, so each line a wrap cuts it into is rounded alike. */
	boxDecorationBreak?: "clone";
};

/**
 * The inline CSS of the `<span>` a run is drawn in: the typography it overrides
 * and the ground its highlight or its code is painted on. Read by the display
 * (RichTextContent) and the editing surface (editableTextDom) alike, so opening
 * the editor changes nothing on screen.
 *
 * No padding: the box is measured without any (layoutVisualLines). A link adds
 * nothing here, its underline being the `<a>`'s inside the span (TEXT_LINK_CSS).
 *
 * @param run - The run, or its style alone. A `highlight` wins over the ground of
 *   `code`, whose rounding stays
 */
export const resolveTextRunCss = (run: TextRunStyle): TextRunCss => ({
	// The box's own resolver, so "auto" follows the theme here too (issue #38).
	color:
		run.fontColor === undefined
			? undefined
			: resolveAutoColor(run.fontColor, "ink"),
	fontSize: run.fontSize === undefined ? undefined : `${run.fontSize}px`,
	fontFamily: resolveRunFontFamily(run),
	fontWeight: run.fontWeight,
	fontStyle: run.fontStyle,
	textDecoration: run.textDecoration,
	...(run.code === true && {
		backgroundColor: INLINE_CODE_GROUND,
		borderRadius: `${INLINE_CODE_CORNER_RADIUS}px`,
		boxDecorationBreak: "clone",
	}),
	...(run.highlight !== undefined && { backgroundColor: run.highlight }),
});

/**
 * The inline CSS of the `<a>` a linked run's characters sit in, inside the run's
 * own `<span>`: an underline, over whatever line the run draws, and nothing else.
 * The color and the font are stated as inherited because the browser colors a
 * link, and a page's `a` rule often sets its weight.
 */
export const TEXT_LINK_CSS = {
	color: "inherit",
	font: "inherit",
	textDecoration: "underline",
} as const;

/** Where every link of a drawn text opens, exported SVG included: a tab of its own, told nothing of this page. */
export const TEXT_LINK_TARGET_ATTRIBUTES = {
	target: "_blank",
	rel: "noopener noreferrer",
} as const;
