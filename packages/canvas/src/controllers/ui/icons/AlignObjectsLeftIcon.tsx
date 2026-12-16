import { memo } from "react";

type AlignObjectsLeftIconProps = {
	width?: number;
	height?: number;
};

// Whole-pixel rectangles on a 16 px grid, snapped by crispEdges: the sidebar
// draws these at 16 px, where anything scaled or rounded blurs.
const AlignObjectsLeftIconComponent: React.FC<AlignObjectsLeftIconProps> = ({
	width = 16,
	height = 16,
}) => {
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
			<rect x="4" y="3" width="10" height="4" />
			<rect x="4" y="9" width="6" height="4" />
		</svg>
	);
};

export const AlignObjectsLeftIcon = memo(AlignObjectsLeftIconComponent);
