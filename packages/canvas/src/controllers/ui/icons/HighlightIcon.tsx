import { memo } from "react";

import { calcMixedColorSegments } from "../utils/calcMixedColorSegments";

type HighlightIconProps = {
	width?: number;
	height?: number;
	fill?: string;
	/** What is painted behind the letter: a CSS color, `"transparent"` where the text has no highlight. */
	backgroundColor: string;
	/**
	 * The highlights of a selection that disagrees, `"transparent"` standing for
	 * text with none. The box is then split into upright pieces of the first three
	 * (MAX_MIXED_COLOR_SEGMENTS), left to right, and `backgroundColor` is ignored.
	 * Omitted draws `backgroundColor` alone.
	 */
	mixedColors?: readonly string[];
	title?: string;
};

const BOX_START = 2;
const BOX_SIZE = 20;

/**
 * Highlight icon.
 * Displays the letter "A" with the highlight color painted behind it, the box it
 * fills outlined so it stands while nothing is painted.
 */
const HighlightIconComponent: React.FC<HighlightIconProps> = ({
	width = 24,
	height = 24,
	fill = "currentColor",
	backgroundColor,
	mixedColors,
	title = "Highlight",
}) => (
	<svg
		width={width}
		height={height}
		viewBox="0 0 24 24"
		xmlns="http://www.w3.org/2000/svg"
	>
		<title>{title}</title>
		{calcMixedColorSegments(mixedColors ?? [backgroundColor]).map((segment) => (
			<rect
				key={segment.start}
				x={BOX_START + segment.start * BOX_SIZE}
				y={BOX_START}
				width={(segment.end - segment.start) * BOX_SIZE}
				height={BOX_SIZE}
				style={{ fill: segment.color }}
			/>
		))}
		<rect
			x={BOX_START + 0.5}
			y={BOX_START + 0.5}
			width={BOX_SIZE - 1}
			height={BOX_SIZE - 1}
			fill="none"
			stroke={fill}
			strokeOpacity="0.4"
			strokeWidth="1"
		/>
		<text
			x="50%"
			y="50%"
			dominantBaseline="central"
			textAnchor="middle"
			fontFamily="Arial, Helvetica, sans-serif"
			fontSize="17"
			fontWeight="500"
			fill={fill}
		>
			A
		</text>
	</svg>
);

export const HighlightIcon = memo(HighlightIconComponent);
