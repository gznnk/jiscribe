import { memo } from "react";

type DistributeHorizontallyIconProps = {
	width?: number;
	height?: number;
};

const DistributeHorizontallyIconComponent: React.FC<
	DistributeHorizontallyIconProps
> = ({ width = 24, height = 24 }) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
		>
			<line
				x1="4"
				y1="3"
				x2="4"
				y2="21"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<line
				x1="20"
				y1="3"
				x2="20"
				y2="21"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<rect x="9.5" y="6" width="5" height="12" rx="1" fill="currentColor" />
		</svg>
	);
};

export const DistributeHorizontallyIcon = memo(
	DistributeHorizontallyIconComponent,
);
