import { memo } from "react";

type PreviewIconProps = {
	width?: number;
	height?: number;
};

/**
 * Preview icon: an eye, the conventional glyph for looking without editing.
 *
 * Drawn at 24px like every other icon on the bar: the eye's corners, its
 * widest points and the pupil's extremes sit on whole numbers, so the
 * stroke-width 2 outline covers whole pixels where it runs straight up or
 * across.
 */
const PreviewIconComponent: React.FC<PreviewIconProps> = ({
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
		>
			<path
				d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinejoin="round"
			/>
			<circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
		</svg>
	);
};

export const PreviewIcon = memo(PreviewIconComponent);
