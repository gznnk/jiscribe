import { memo } from "react";

type AlignObjectsBottomIconProps = {
	width?: number;
	height?: number;
};

// Whole-pixel rectangles on a 16 px grid, snapped by crispEdges: the sidebar
// draws these at 16 px, where anything scaled or rounded blurs.
const AlignObjectsBottomIconComponent: React.FC<
	AlignObjectsBottomIconProps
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
			<rect x="1" y="14" width="14" height="1" />
			<rect x="3" y="2" width="4" height="10" />
			<rect x="9" y="6" width="4" height="6" />
		</svg>
	);
};

export const AlignObjectsBottomIcon = memo(AlignObjectsBottomIconComponent);
