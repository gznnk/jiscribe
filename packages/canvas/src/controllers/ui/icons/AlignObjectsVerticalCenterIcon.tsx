import { memo } from "react";

type AlignObjectsVerticalCenterIconProps = {
	width?: number;
	height?: number;
};

// Whole-pixel rectangles on a 16 px grid, snapped by crispEdges: the sidebar
// draws these at 16 px, where anything scaled or rounded blurs.
const AlignObjectsVerticalCenterIconComponent: React.FC<
	AlignObjectsVerticalCenterIconProps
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
			<rect x="1" y="8" width="14" height="1" />
			<rect x="3" y="3" width="4" height="11" />
			<rect x="9" y="5" width="4" height="7" />
		</svg>
	);
};

export const AlignObjectsVerticalCenterIcon = memo(
	AlignObjectsVerticalCenterIconComponent,
);
