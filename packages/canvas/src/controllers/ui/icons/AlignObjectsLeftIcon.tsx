import { memo } from "react";

type AlignObjectsLeftIconProps = {
	width?: number;
	height?: number;
};

const AlignObjectsLeftIconComponent: React.FC<AlignObjectsLeftIconProps> = ({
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
				x1="4"
				y1="3"
				x2="4"
				y2="21"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<rect x="7" y="5" width="13" height="5" rx="1" fill="currentColor" />
			<rect x="7" y="14" width="8" height="5" rx="1" fill="currentColor" />
		</svg>
	);
};

export const AlignObjectsLeftIcon = memo(AlignObjectsLeftIconComponent);
