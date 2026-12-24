const STROKE_WIDTH_PX = 1;
const DASH_LENGTH_PX = 4;
const DASH_GAP_PX = 3;

/**
 * Stroke of the dashed guide lines (SnapGuides, AxisLockGuide), drawn during a
 * drag or for the rubber band of a path being placed, in world units at `zoom`,
 * so the lines look the same on screen at any zoom.
 * `dashPeriod` is the world length of one dash plus its gap.
 */
export const calcGuideStroke = (
	zoom: number,
): { strokeWidth: number; strokeDasharray: string; dashPeriod: number } => {
	const dashLength = DASH_LENGTH_PX / zoom;
	const dashGap = DASH_GAP_PX / zoom;
	return {
		strokeWidth: STROKE_WIDTH_PX / zoom,
		strokeDasharray: `${dashLength}, ${dashGap}`,
		dashPeriod: dashLength + dashGap,
	};
};
