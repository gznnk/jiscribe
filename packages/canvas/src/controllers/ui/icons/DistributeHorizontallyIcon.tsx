import { memo } from "react";

type DistributeHorizontallyIconProps = {
	width?: number;
	height?: number;
};

// Whole-pixel rectangles on a 16 px grid, snapped by crispEdges: the sidebar
// draws these at 16 px, where anything scaled or rounded blurs.
const DistributeHorizontallyIconComponent: React.FC<
	DistributeHorizontallyIconProps
> = ({ width = 16, height = 16 }) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 16 16"
			xmlns="http://www.w3.org/2000/svg"
			fill="currentColor"
			shapeRendering="crispEdges"
		>
			<rect x="1" y="1" width="1" height="14" />
			<rect x="14" y="1" width="1" height="14" />
			<rect x="6" y="3" width="4" height="10" />
		</svg>
	);
};

export const DistributeHorizontallyIcon = memo(
	DistributeHorizontallyIconComponent,
);
