import { memo } from "react";

type WarningIconProps = {
	width?: number;
	height?: number;
};

/**
 * Warning (triangle) icon. Hidden from assistive technology and without a
 * `<title>`, since it only repeats what the text or the label beside it says.
 */
const WarningIconComponent: React.FC<WarningIconProps> = ({
	width = 24,
	height = 24,
}) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox="0 0 24 24"
			fill="none"
			xmlns="http://www.w3.org/2000/svg"
			aria-hidden="true"
		>
			<path
				d="M12 4 21 20H3Z"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinejoin="round"
			/>
			<path
				d="M12 10v4.5"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
			<circle cx="12" cy="17.25" r="1.1" fill="currentColor" />
		</svg>
	);
};

export const WarningIcon = memo(WarningIconComponent);
