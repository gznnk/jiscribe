import type { ViewDoc } from "@jiscribe/doc";
import { resolveViewPadding } from "@jiscribe/doc";
import { convertBoundingBoxToRect } from "@jiscribe/geometry";
import type { Rect } from "@jiscribe/geometry";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { calcScrollBounds } from "../camera/calcScrollBounds";
import type { VisualExtentRegistries } from "../extent/VisualExtentRegistries";

/**
 * The box a nested canvas's frame shows, in the nested document's own space:
 * the padded content extent, which is what the scroll wall measures as well.
 * The one definition the drawing and entering share, so the fit a frame is
 * drawn at is the fit it is entered at.
 *
 * @param view - The nested document's `view`; a padding side it leaves out is 0
 * @param objects - The nested document's objects; every one is walked
 * @param visualExtentRegistries - Measures what is drawn, connector routes and
 *   outside captions included
 * @returns Null when nothing in the document has an extent
 */
export const calcPaddedContentBox = (
	view: ViewDoc | undefined,
	objects: Record<string, ObjectState>,
	visualExtentRegistries: VisualExtentRegistries,
): Rect | null => {
	const paddedContentBounds = calcScrollBounds(
		resolveViewPadding(view?.padding),
		objects,
		visualExtentRegistries,
	);
	return paddedContentBounds === null
		? null
		: convertBoundingBoxToRect(paddedContentBounds);
};
