import { memo } from "react";

type HeadingNumbersIconProps = {
	width?: number;
	height?: number;
};

/**
 * Heading numbers icon.
 * Displays "1." before a long line and "2." before a shorter one.
 */
const HeadingNumbersIconComponent: React.FC<HeadingNumbersIconProps> = ({
	width = 24,
	height = 24,
}) => (
	<svg
		width={width}
		height={height}
		viewBox="0 0 24 24"
		xmlns="http://www.w3.org/2000/svg"
		fill="none"
		stroke="currentColor"
		strokeWidth="1.75"
		strokeLinecap="round"
		strokeLinejoin="round"
	>
		<path d="M4 5.5 L5.75 4 L5.75 10" />
		<path d="M4 15.25 C4.25 13.5 7.5 13.5 7.25 15.5 C7.1 16.8 5 18.5 4 20 L7.5 20" />
		<path d="M9.75 10 L9.75 10.01 M10.25 20 L10.25 20.01" />
		<path d="M13 7.5 L21 7.5 M13 17 L18.5 17" />
	</svg>
);

export const HeadingNumbersIcon = memo(HeadingNumbersIconComponent);
