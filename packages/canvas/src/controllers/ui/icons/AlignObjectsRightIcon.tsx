import { memo } from "react";

type AlignObjectsRightIconProps = {
	width?: number;
	height?: number;
};

const AlignObjectsRightIconComponent: React.FC<AlignObjectsRightIconProps> = ({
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
			<line
				x1="20"
				y1="3"
				x2="20"
				y2="21"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<rect x="4" y="5" width="13" height="5" rx="1" fill="currentColor" />
			<rect x="9" y="14" width="8" height="5" rx="1" fill="currentColor" />
		</svg>
	);
};

export const AlignObjectsRightIcon = memo(AlignObjectsRightIconComponent);
