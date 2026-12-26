import type { Rect } from "@jiscribe/geometry";

/**
 * How an embedded canvas's document is drawn in its frame: an inner point `p` lands
 * at `p * scale + offset` in the outer space.
 */
export type EmbeddedCanvasFit = {
	/** Uniform scale from the inner space to the outer one, in (0, 1]; 0 only for a frame with no width or no height. */
	scale: number;
	/** Outer x an inner x of 0 lands at. */
	offsetX: number;
	/** Outer y an inner y of 0 lands at. */
	offsetY: number;
};

/**
 * Fits an embedded canvas's document into its frame: scaled down uniformly until
 * the shown box fits, never up, and centred in the frame. The caller clips the
 * drawing to the frame.
 *
 * @param frame - The frame's box in the outer space, unturned (an embedded canvas is never turned)
 * @param paddedContentBox - The box to show, in the inner space: the embedded
 *   content's bounds grown by its document's `view.padding`. Null for a document
 *   with no measurable content, which is drawn at scale 1 with the inner origin
 *   at the frame's top-left. A side of 0 (a lone vertical or horizontal line)
 *   does not constrain the scale, and is centred all the same
 * @returns Scale 1 whenever the box fits the frame as it is; a frame side of 0
 *   against a box side above 0 gives scale 0. Never NaN or Infinity for finite input
 */
export const calcEmbeddedCanvasFit = (
	frame: Rect,
	paddedContentBox: Rect | null,
): EmbeddedCanvasFit => {
	if (paddedContentBox === null) {
		return { scale: 1, offsetX: frame.x, offsetY: frame.y };
	}
	const widthScale =
		paddedContentBox.width > 0
			? frame.width / paddedContentBox.width
			: Infinity;
	const heightScale =
		paddedContentBox.height > 0
			? frame.height / paddedContentBox.height
			: Infinity;
	const scale = Math.min(1, widthScale, heightScale);
	const boxCenterX = paddedContentBox.x + paddedContentBox.width / 2;
	const boxCenterY = paddedContentBox.y + paddedContentBox.height / 2;
	return {
		scale,
		offsetX: frame.x + frame.width / 2 - boxCenterX * scale,
		offsetY: frame.y + frame.height / 2 - boxCenterY * scale,
	};
};
