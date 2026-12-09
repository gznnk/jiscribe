import type { RichText } from "../../../../../model/objects/types/text/RichText";
import type { TextVerticalBasis } from "../../../../../model/objects/types/text/TextVerticalBasis";
import type { ObjectDocTextRegionCalculator } from "../../../../../plugin/ObjectDocTextRegion";
import { layoutVisualLines } from "../../../layout/layoutVisualLines";
import type { TextMeasureFont } from "../../../measure/TextMeasureFont";
import { calcTextContentBox } from "../../calcTextContentBox";

/**
 * Whether a shape of this height holds the text with the comfort padding around
 * it, worked out from the region and one layout. The one fact the smallest-height
 * suites rest on, and deliberately free of the search's own machinery — no
 * bisection, no walk, no turning a height down against a layout already run — so
 * that agreeing with it says something. The one thing it does borrow is the
 * memo, which is not an assumption but the definition: the text wraps by the
 * width alone.
 *
 * The frame basis is spelled out as the placement it is — the block centred on
 * the whole height, both its edges clearing the declared region by the padding —
 * rather than as the single allowance the search reduces that to, so the two are
 * not the same arithmetic twice.
 *
 * @param paddingEm - Room above and below the text, in multiples of `font.fontSize`, as `calcAutoShapeHeight` takes it
 */
export const createFitTest = (
	text: RichText,
	font: TextMeasureFont,
	textRegion: ObjectDocTextRegionCalculator,
	basis: TextVerticalBasis,
	paddingEm: number,
): ((
	shape: Record<string, unknown> & { width: number },
	height: number,
) => boolean) => {
	const textHeightByWidth = new Map<number, number>();
	const comfortPadding = font.fontSize * paddingEm;
	return (shape, height) => {
		const region = textRegion({ ...shape, height }, "body");
		const box = calcTextContentBox(region);
		let textHeight = textHeightByWidth.get(box.width);
		if (textHeight === undefined) {
			textHeight = layoutVisualLines(text, font, box.width).reduce(
				(total, line) => total + line.height,
				0,
			);
			textHeightByWidth.set(box.width, textHeight);
		}
		if (basis === "region") {
			return textHeight + comfortPadding * 2 <= box.height;
		}
		const frameBox = calcTextContentBox({
			x: region.x,
			y: -height / 2,
			width: region.width,
			height,
		});
		const blockTop =
			frameBox.y + (frameBox.height - textHeight) / 2 - comfortPadding;
		const blockBottom = blockTop + textHeight + comfortPadding * 2;
		return blockTop >= box.y && blockBottom <= box.y + box.height;
	};
};
