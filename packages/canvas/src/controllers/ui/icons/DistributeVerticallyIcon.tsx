import { memo } from "react";

type DistributeVerticallyIconProps = {
	width?: number;
	height?: number;
};

const DistributeVerticallyIconComponent: React.FC<
	DistributeVerticallyIconProps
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
				y1="4"
				x2="21"
				y2="4"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<line
				x1="3"
				y1="20"
				x2="21"
				y2="20"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<rect x="6" y="9.5" width="12" height="5" rx="1" fill="currentColor" />
		</svg>
	);
};

export const DistributeVerticallyIcon = memo(DistributeVerticallyIconComponent);
