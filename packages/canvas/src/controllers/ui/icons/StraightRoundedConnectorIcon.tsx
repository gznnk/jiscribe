import { memo } from "react";

type StraightRoundedConnectorIconProps = {
	width?: number;
	height?: number;
	fill?: string;
	title?: string;
};

/**
 * Rounded straight connector routing icon: StraightConnectorIcon's diagonal bent once, the bend
 * rounded (the single line it draws has no corner to round).
 */
const StraightRoundedConnectorIconComponent: React.FC<
	StraightRoundedConnectorIconProps
> = ({
	width = 24,
	height = 24,
	fill = "currentColor",
	title = "Straight, rounded",
}) => (
	<svg
		width={width}
		height={height}
		viewBox="0 0 24 24"
		xmlns="http://www.w3.org/2000/svg"
	>
		<title>{title}</title>
		<path
			d="M5 19 L6.95 11.86 Q8 8 11.86 6.95 L19 5"
			fill="none"
			stroke={fill}
			strokeWidth="2"
			strokeLinejoin="round"
		/>
		<circle cx="5" cy="19" r="2" fill={fill} />
		<circle cx="19" cy="5" r="2" fill={fill} />
	</svg>
);

export const StraightRoundedConnectorIcon = memo(
	StraightRoundedConnectorIconComponent,
);
