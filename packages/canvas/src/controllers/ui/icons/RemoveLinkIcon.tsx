import { memo } from "react";

type RemoveLinkIconProps = {
	width?: number;
	height?: number;
	fill?: string;
	title?: string;
};

/**
 * Remove link icon.
 * The two links of LinkIcon, struck through instead of joined.
 */
const RemoveLinkIconComponent: React.FC<RemoveLinkIconProps> = ({
	width = 24,
	height = 24,
	fill = "currentColor",
	title = "Remove link",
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
			d="M9 7 H8 a5 5 0 0 0 0 10 H9 M15 7 H16 a5 5 0 0 1 0 10 H15 M16 4 L8 20"
			stroke={fill}
			strokeWidth="2"
			strokeLinecap="round"
		/>
	</svg>
);

export const RemoveLinkIcon = memo(RemoveLinkIconComponent);
