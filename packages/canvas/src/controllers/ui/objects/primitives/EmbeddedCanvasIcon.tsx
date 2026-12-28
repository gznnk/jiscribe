import { memo } from "react";

type EmbeddedCanvasIconProps = {
	width?: number;
	height?: number;
};

const EmbeddedCanvasIconComponent: React.FC<EmbeddedCanvasIconProps> = ({
	width = 24,
	height = 24,
}) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			xmlns="http://www.w3.org/2000/svg"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
		>
			<rect x="3" y="4" width="18" height="16" rx="1" />
			{/* The shape it holds, off centre so that it does not read as a double border */}
			<rect x="7" y="8" width="6" height="5" />
		</svg>
	);
};

export const EmbeddedCanvasIcon = memo(EmbeddedCanvasIconComponent);
