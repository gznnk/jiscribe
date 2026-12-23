import { memo } from "react";

type CodeIconProps = {
	width?: number;
	height?: number;
	fill?: string;
	title?: string;
};

/**
 * Inline code icon.
 * Displays a pair of angle brackets with a slash between them.
 */
const CodeIconComponent: React.FC<CodeIconProps> = ({
	width = 24,
	height = 24,
	fill = "currentColor",
	title = "Inline code",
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
			d="M8 7 L3 12 L8 17 M16 7 L21 12 L16 17 M13.5 5 L10.5 19"
			stroke={fill}
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
		/>
	</svg>
);

export const CodeIcon = memo(CodeIconComponent);
