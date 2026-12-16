import { memo } from "react";

type AlignObjectsTopIconProps = {
	width?: number;
	height?: number;
};

const AlignObjectsTopIconComponent: React.FC<AlignObjectsTopIconProps> = ({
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
				x1="3"
				y1="4"
				x2="21"
				y2="4"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<rect x="5" y="7" width="5" height="13" rx="1" fill="currentColor" />
			<rect x="14" y="7" width="5" height="8" rx="1" fill="currentColor" />
		</svg>
	);
};

export const AlignObjectsTopIcon = memo(AlignObjectsTopIconComponent);
