import { memo } from "react";

type LinkIconProps = {
	width?: number;
	height?: number;
	fill?: string;
	title?: string;
};

/**
 * Link icon.
 * Displays two links of a chain, joined by a bar.
 */
const LinkIconComponent: React.FC<LinkIconProps> = ({
	width = 24,
	height = 24,
	fill = "currentColor",
	title = "Link",
}) => (
	<svg
		width={width}
		height={height}
		viewBox="0 0 24 24"
		xmlns="http://www.w3.org/2000/svg"
		fill="none"
	>
		<title>{title}</title>
		<path
			d="M10 7 H8 a5 5 0 0 0 0 10 H10 M14 7 H16 a5 5 0 0 1 0 10 H14 M8 12 H16"
			stroke={fill}
			strokeWidth="2"
			strokeLinecap="round"
		/>
	</svg>
);

export const LinkIcon = memo(LinkIconComponent);
