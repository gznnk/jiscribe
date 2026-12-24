import type { Rect } from "@jiscribe/geometry";

import type { LayoutAxis } from "../shared/LayoutAxis";
import type { LayoutSide } from "../shared/types";

/** Which sides face each other along the rank axis, read off the two boxes' centres. */
export const calcRankFacingSides = (
	source: Rect,
	target: Rect,
	axis: LayoutAxis,
): { sourceSide: LayoutSide; targetSide: LayoutSide } => {
	const delta =
		axis.alongStart(target) +
		axis.alongExtent(target) / 2 -
		(axis.alongStart(source) + axis.alongExtent(source) / 2);
	return delta >= 0
		? { sourceSide: axis.aheadSide, targetSide: axis.behindSide }
		: { sourceSide: axis.behindSide, targetSide: axis.aheadSide };
};
