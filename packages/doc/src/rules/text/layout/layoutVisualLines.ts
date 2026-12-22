import { scanFirstOverflow, searchFirstOverflow } from "./findFirstOverflow";
import { isMonotoneWidthText } from "./isMonotoneWidthText";
import { createOffsetMeasurer, splitAuthoredLines } from "./textOffsets";
import type { VisualLine } from "./VisualLine";
import { wrapLine } from "./wrapLine";
import type { RichText } from "../../../model/objects/types/text/RichText";
import type { TextMeasureFont } from "../measure/TextMeasureFont";

/**
 * The lines a text is drawn as, each with the size it takes. Simulates the
 * `white-space: pre-wrap; word-break: break-word` the text boxes are drawn with
 * (TextOverlayFrameStyled / see ConnectorLabelStyled): lines break at spaces, a
 * word longer than the line breaks between characters, and CJK, most emoji and a
 * few other scripts break between characters. A body styled per range is
 * measured run by run, so a part drawn larger both widens its line and makes
 * that line's box taller.
 *
 * In a browser, measurement runs on an offscreen canvas, so this can be called
 * every frame; the result matches the drawing only while the drawn font matches
 * `font`. Elsewhere it goes through whichever implementation the host offered
 * (`offerTextMeasurement`).
 *
 * An authored line made only of characters whose shaping never lets a longer
 * stretch measure narrower ({@link isMonotoneWidthText}) has its breaks searched
 * for, in O(log n) measurements per visual line. Any other line — an emoji
 * sequence, a combining mark, a joining script — is scanned piece by piece,
 * since a search there can step over a stretch that overflowed.
 *
 * @param text - The whole text, authored newlines included; an empty string yields one line, as does each empty line
 * @param font - Font the slot is drawn with, which each run overrides only where it sets a field; a family other than the drawn one moves where lines break
 * @param availableWidth - Content width the text wraps in (box width minus its horizontal padding and border), in local pixels; anything below 1 is treated as 1, and `undefined` lays the text out as authored, breaking only at newlines
 * @returns One entry per drawn line, top to bottom, never empty. Under an estimating measurement the widths are proportional rather than faithful, so the line count is indicative and the line boxes are not
 */
export const layoutVisualLines = (
	text: RichText,
	font: TextMeasureFont,
	availableWidth?: number,
): VisualLine[] => {
	const { plain, measurer } = createOffsetMeasurer(text, font);

	const wrapWidth =
		availableWidth === undefined ? undefined : Math.max(1, availableWidth);
	return splitAuthoredLines(plain)
		.flatMap((line) =>
			wrapWidth === undefined
				? [{ ...line, width: measurer.width(line.start, line.end) }]
				: wrapLine(
						plain,
						line,
						measurer,
						wrapWidth,
						isMonotoneWidthText(plain.slice(line.start, line.end))
							? searchFirstOverflow
							: scanFirstOverflow,
					),
		)
		.map((line) => ({
			start: line.start,
			end: line.end,
			width: line.width,
			height: measurer.lineHeight(line.start, line.end),
		}));
};
