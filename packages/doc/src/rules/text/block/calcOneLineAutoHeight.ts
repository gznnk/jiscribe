import { TEXT_LINE_HEIGHT } from "../layout/textLineHeight";
import type { TextMeasureFont } from "../measure/TextMeasureFont";

/**
 * Height a shape that derives its height is drawn at where no height holds its
 * text (`calcAutoShapeHeight` answers null): one line box of the body font with
 * the comfort padding above and below, so the shape stays a visible label-sized
 * box rather than collapsing to nothing.
 *
 * @param font - The body font; only `fontSize` is read, in px, whatever sizes the runs set
 * @param paddingEm - Room above and below the line in multiples of `font.fontSize`, already resolved (`resolveAutoHeightPaddingEm`); 0 leaves the bare line box
 * @returns The height in whole pixels, rounded up
 */
export const calcOneLineAutoHeight = (
	font: Pick<TextMeasureFont, "fontSize">,
	paddingEm: number,
): number =>
	Math.ceil(font.fontSize * TEXT_LINE_HEIGHT + font.fontSize * paddingEm * 2);
