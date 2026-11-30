import type { RichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import type { TextAlign } from "@jiscribe/doc/model/objects/types/text/TextAlign";
import { TEXT_BLOCK_WIDTH_SLACK } from "@jiscribe/doc/rules/text/block/textBlockWidthSlack";
import {
	TEXT_BOX_PADDING_X,
	TEXT_BOX_PADDING_Y,
} from "@jiscribe/doc/rules/text/block/textBoxPadding";
import { layoutVisualLines } from "@jiscribe/doc/rules/text/layout/layoutVisualLines";
import type { TextMeasureFont } from "@jiscribe/doc/rules/text/measure/TextMeasureFont";
import type { Dimensions, Rect } from "@jiscribe/geometry";

/**
 * The bands a frameless text can be picked by: one per line, each covering only
 * that line's own glyphs and sitting where the alignment puts them, so the blank
 * side of a short line lets the pointer through to whatever is underneath. A band
 * spans the full line height the layout gives it, leading included, since a gap
 * the height of the leading would be too fine to aim at either way.
 *
 * An empty line yields no band at all — there is nothing there to pick — with
 * one exception: a text whose lines are all empty falls back to a single band
 * over the whole box, or a text emptied down to nothing could no longer be
 * selected or deleted.
 *
 * @param text - The whole text, authored newlines included; without a wrap width the lines are taken as authored
 * @param font - Font the text is drawn with, which each run overrides only where it sets a field; a family other than the drawn one shifts every band's width and height
 * @param boxSize - Size of the box the text was measured into (calcTextBlockSize, or calcWrappedTextBlockSize with a wrap width); bands never exceed its width, and the first and last lines take its vertical padding
 * @param textAlign - Side the drawn lines are pulled to inside the box; omitted takes TextOverlayFrame's own default, so a band always sits under the glyphs rather than where they would be if left-aligned
 * @param wrapWidth - Content width the lines wrap in (the box minus its horizontal padding), for a box whose width is stored rather than measured (`textLayout: "block"`); omitted lays the text out as authored
 * @returns Bands top to bottom in the shape's local coordinates, the box centered on the origin (x = -width/2 is the box's left edge), never empty
 */
export const calcTextLineHitRects = (
	text: RichText,
	font: TextMeasureFont,
	boxSize: Dimensions,
	textAlign: TextAlign = "center",
	wrapWidth?: number,
): Rect[] => {
	const lines = layoutVisualLines(text, font, wrapWidth);
	const boxLeft = -boxSize.width / 2;
	const boxTop = -boxSize.height / 2;
	const lastLineIndex = lines.length - 1;

	/** Left edge of a band of `bandWidth`, placed under the glyphs its line draws. */
	const bandLeft = (bandWidth: number): number => {
		if (textAlign === "center") {
			return -bandWidth / 2;
		}
		if (textAlign === "right") {
			return boxLeft + boxSize.width - bandWidth;
		}
		return boxLeft;
	};

	const lineRects: Rect[] = [];
	// Lines advance by their own box height, so a line drawn larger pushes the
	// ones under it down exactly as the drawing does.
	let lineTop = boxTop + TEXT_BOX_PADDING_Y;
	lines.forEach((line, lineIndex) => {
		const bandTop = lineTop;
		lineTop += line.height;
		if (line.width <= 0) {
			return;
		}
		// The box's own padding belongs to the outermost lines, so the edges of the
		// box stay grabbable; the 2px are too few to be worth aiming past.
		const topPadding = lineIndex === 0 ? TEXT_BOX_PADDING_Y : 0;
		const bottomPadding = lineIndex === lastLineIndex ? TEXT_BOX_PADDING_Y : 0;

		const bandWidth = Math.min(
			boxSize.width,
			line.width + TEXT_BOX_PADDING_X * 2 + TEXT_BLOCK_WIDTH_SLACK,
		);

		lineRects.push({
			x: bandLeft(bandWidth),
			y: bandTop - topPadding,
			width: bandWidth,
			height: line.height + topPadding + bottomPadding,
		});
	});

	if (lineRects.length === 0) {
		return [
			{
				x: boxLeft,
				y: boxTop,
				width: boxSize.width,
				height: boxSize.height,
			},
		];
	}

	return lineRects;
};
