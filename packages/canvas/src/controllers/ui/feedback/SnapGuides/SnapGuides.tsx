import { memo } from "react";

import { theme } from "../../../../foundation/theme/themeTokens";
import type { SnapFeedback } from "../../../CanvasTypes";
import { calcGuideStroke } from "../utils/guideStroke";

type SnapGuidesProps = {
	snapFeedback: SnapFeedback | null;
	zoom: number;
};

/**
 * Returns a dash offset that pins the dash pattern to canvas coordinates, so the pattern
 * stays stationary even when the line's start point moves during a drag or with
 * the rubber band of a path being placed.
 * Normalized to [0, dashPeriod) because a negative stroke-dashoffset is an error in SVG 1.1.
 */
const calcDashOffset = (
	lineStartCoordinate: number,
	dashPeriod: number,
): number => ((lineStartCoordinate % dashPeriod) + dashPeriod) % dashPeriod;
/** Number of screen pixels to extend the guide line beyond each endpoint */
const EXTENSION_PX = 16;

const SnapGuidesComponent: React.FC<SnapGuidesProps> = ({
	snapFeedback,
	zoom,
}) => {
	if (!snapFeedback) {
		return null;
	}

	const ext = EXTENSION_PX / zoom;
	const { strokeWidth, strokeDasharray, dashPeriod } = calcGuideStroke(zoom);

	return (
		<>
			{/* X-axis snap: vertical guide lines (may appear for each of left/right/center) */}
			{/* The aligned X coordinate is held directly by the line's x1 (=x2). data-testid only enumerates the axis. */}
			{snapFeedback.x.map((guide) => (
				<line
					key={guide.coordinate}
					data-testid="snap-guide:x"
					x1={guide.coordinate}
					y1={guide.lineStart - ext}
					x2={guide.coordinate}
					y2={guide.lineEnd + ext}
					strokeWidth={strokeWidth}
					strokeDasharray={strokeDasharray}
					strokeDashoffset={calcDashOffset(guide.lineStart - ext, dashPeriod)}
					pointerEvents="none"
					// The color may hold var(--jiscribe-*), so it is applied via style.
					style={{ stroke: theme.handleAccent }}
				/>
			))}
			{/* Y-axis snap: horizontal guide lines (may appear for each of top/bottom/center) */}
			{snapFeedback.y.map((guide) => (
				<line
					key={guide.coordinate}
					data-testid="snap-guide:y"
					x1={guide.lineStart - ext}
					y1={guide.coordinate}
					x2={guide.lineEnd + ext}
					y2={guide.coordinate}
					strokeWidth={strokeWidth}
					strokeDasharray={strokeDasharray}
					strokeDashoffset={calcDashOffset(guide.lineStart - ext, dashPeriod)}
					pointerEvents="none"
					// The color may hold var(--jiscribe-*), so it is applied via style.
					style={{ stroke: theme.handleAccent }}
				/>
			))}
		</>
	);
};

export const SnapGuides = memo(SnapGuidesComponent);
