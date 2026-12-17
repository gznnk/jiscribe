import { memo } from "react";

type CurvedConnectorIconProps = {
	width?: number;
	height?: number;
	fill?: string;
	title?: string;
};

/**
 * Curved connector routing icon: an S-shaped curve between the endpoints StraightConnectorIcon
 * joins with a single line.
 */
const CurvedConnectorIconComponent: React.FC<CurvedConnectorIconProps> = ({
	width = 24,
	height = 24,
	fill = "currentColor",
	title = "Curved",
}) => (
	<svg
		width={width}
		height={height}
		viewBox="0 0 24 24"
		xmlns="http://www.w3.org/2000/svg"
	>
		<title>{title}</title>
		<path d="M5 19 C17 19 7 5 19 5" fill="none" stroke={fill} strokeWidth="2" />
		<circle cx="5" cy="19" r="2" fill={fill} />
		<circle cx="19" cy="5" r="2" fill={fill} />
	</svg>
);

export const CurvedConnectorIcon = memo(CurvedConnectorIconComponent);
