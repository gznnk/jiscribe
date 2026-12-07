import { memo } from "react";

type OrthogonalRoundedConnectorIconProps = {
	width?: number;
	height?: number;
	fill?: string;
	title?: string;
};

/**
 * Rounded orthogonal connector routing icon: OrthogonalConnectorIcon's path with its corners rounded.
 */
const OrthogonalRoundedConnectorIconComponent: React.FC<
	OrthogonalRoundedConnectorIconProps
> = ({
	width = 24,
	height = 24,
	fill = "currentColor",
	title = "Orthogonal, rounded",
}) => (
	<svg
		width={width}
		height={height}
		viewBox="0 0 24 24"
		xmlns="http://www.w3.org/2000/svg"
	>
		<title>{title}</title>
		<path
			d="M5 19 L5 15 Q5 12 8 12 L16 12 Q19 12 19 9 L19 5"
			fill="none"
			stroke={fill}
			strokeWidth="2"
			strokeLinejoin="round"
		/>
		<circle cx="5" cy="19" r="2" fill={fill} />
		<circle cx="19" cy="5" r="2" fill={fill} />
	</svg>
);

export const OrthogonalRoundedConnectorIcon = memo(
	OrthogonalRoundedConnectorIconComponent,
);
