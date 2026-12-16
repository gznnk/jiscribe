import { memo } from "react";

type AlignObjectsBottomIconProps = {
	width?: number;
	height?: number;
};

const AlignObjectsBottomIconComponent: React.FC<
	AlignObjectsBottomIconProps
> = ({ width = 24, height = 24 }) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
		>
			<line
				x1="3"
				y1="20"
				x2="21"
				y2="20"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<rect x="5" y="4" width="5" height="13" rx="1" fill="currentColor" />
			<rect x="14" y="9" width="5" height="8" rx="1" fill="currentColor" />
		</svg>
	);
};

export const AlignObjectsBottomIcon = memo(AlignObjectsBottomIconComponent);
