import { memo } from "react";

type AlignObjectsHorizontalCenterIconProps = {
	width?: number;
	height?: number;
};

const AlignObjectsHorizontalCenterIconComponent: React.FC<
	AlignObjectsHorizontalCenterIconProps
> = ({ width = 24, height = 24 }) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
		>
			<line
				x1="12"
				y1="2"
				x2="12"
				y2="22"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<rect x="5" y="5" width="14" height="5" rx="1" fill="currentColor" />
			<rect x="8" y="14" width="8" height="5" rx="1" fill="currentColor" />
		</svg>
	);
};

export const AlignObjectsHorizontalCenterIcon = memo(
	AlignObjectsHorizontalCenterIconComponent,
);
