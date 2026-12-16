import { memo } from "react";

type AlignObjectsVerticalCenterIconProps = {
	width?: number;
	height?: number;
};

const AlignObjectsVerticalCenterIconComponent: React.FC<
	AlignObjectsVerticalCenterIconProps
> = ({ width = 24, height = 24 }) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
		>
			<line
				x1="2"
				y1="12"
				x2="22"
				y2="12"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<rect x="5" y="5" width="5" height="14" rx="1" fill="currentColor" />
			<rect x="14" y="8" width="5" height="8" rx="1" fill="currentColor" />
		</svg>
	);
};

export const AlignObjectsVerticalCenterIcon = memo(
	AlignObjectsVerticalCenterIconComponent,
);
