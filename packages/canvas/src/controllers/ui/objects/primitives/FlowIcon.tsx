import { memo } from "react";

type FlowIconProps = {
	width?: number;
	height?: number;
};

/** A column with three stacked blocks in it. */
const FlowIconComponent: React.FC<FlowIconProps> = ({
	width = 24,
	height = 24,
}) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
		>
			<rect
				x="4"
				y="2"
				width="16"
				height="20"
				rx="2"
				ry="2"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinejoin="round"
			/>
			<path
				d="M8 7h8M8 12h8M8 17h5"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
		</svg>
	);
};

export const FlowIcon = memo(FlowIconComponent);
