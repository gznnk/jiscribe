import { memo } from "react";

type DistributeHorizontallyIconProps = {
	width?: number;
	height?: number;
};

// Whole-pixel rectangles, snapped by crispEdges, on a grid of one unit per
// pixel at the size the sidebar draws them (ALIGN_ICON_SIZE in AlignItem):
// anything scaled or rounded blurs there.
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
