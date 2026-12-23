import type { NestedCanvasFit } from "@jiscribe/doc";

/**
 * The SVG transform that draws the outer document in a nested document's own
 * space, so that it lies around the nested objects where it did before the
 * frame was entered (the same mapping as mapBoundsIntoFrame's).
 *
 * @param fit - How the frame draws its document; `scale` must be above 0
 */
export const buildOuterDocumentTransform = ({
	scale,
	offsetX,
	offsetY,
}: NestedCanvasFit): string =>
	`scale(${1 / scale}) translate(${-offsetX} ${-offsetY})`;
