import { memo } from "react";

type AlignObjectsHorizontalCenterIconProps = {
	width?: number;
	height?: number;
};

// Whole-pixel rectangles, snapped by crispEdges, on a grid of one unit per
// pixel at the size the sidebar draws them (ALIGN_ICON_SIZE in AlignItem):
// anything scaled or rounded blurs there.
const AlignObjectsHorizontalCenterIconComponent: React.FC<
	AlignObjectsHorizontalCenterIconProps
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
			<rect x="8" y="1" width="1" height="14" />
			<rect x="3" y="3" width="11" height="4" />
			<rect x="5" y="9" width="7" height="4" />
		</svg>
	);
};

export const AlignObjectsHorizontalCenterIcon = memo(
	AlignObjectsHorizontalCenterIconComponent,
);
