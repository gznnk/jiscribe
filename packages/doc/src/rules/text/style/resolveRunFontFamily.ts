import { MONO_FONT_FAMILY } from "../../../model/objects/types/text/CanvasFontFamily";
import type { TextRunStyle } from "../../../model/objects/types/text/TextRunMarks";

/**
 * The font family one run is drawn in: its own `fontFamily`, else the monospace
 * family for inline code, else the family of the text around it. Read by every side
 * that names a run's font — the drawing, the editing surface, the measurement and
 * the menus — so the box measured for a text is the one its code is drawn in.
 *
 * @param run - The run, or its style alone; an own `fontFamily` wins over `code`
 * @param baseFontFamily - The family of the slot the run sits in. Leave it out where
 *   the run inherits it anyway (a CSS declaration)
 * @returns The CSS font-family list, or `undefined` when neither the run nor
 *   `baseFontFamily` gives one: declare nothing and let the run inherit
 */
export function resolveRunFontFamily(
	run: TextRunStyle,
	baseFontFamily: string,
): string;
export function resolveRunFontFamily(
	run: TextRunStyle,
	baseFontFamily?: string,
): string | undefined;
export function resolveRunFontFamily(
	run: TextRunStyle,
	baseFontFamily?: string,
): string | undefined {
	return (
		run.fontFamily ?? (run.code === true ? MONO_FONT_FAMILY : baseFontFamily)
	);
}
