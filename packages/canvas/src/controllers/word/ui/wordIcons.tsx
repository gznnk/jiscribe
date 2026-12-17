// PROTOTYPE (word mode): the glyphs the word-mode menus need and the canvas icon
// set does not have. Drawn on the canvas icons' grid (24×24, 2px strokes,
// currentColor) so they sit beside them unnoticed.
import { memo } from "react";

type WordIconProps = {
	width?: number;
	height?: number;
};

const strokeProps = {
	fill: "none",
	stroke: "currentColor",
	strokeWidth: 2,
	strokeLinecap: "round",
	strokeLinejoin: "round",
} as const;

const WordSvg: React.FC<WordIconProps & { children: React.ReactNode }> = ({
	width = 24,
	height = 24,
	children,
}) => (
	<svg
		width={width}
		height={height}
		viewBox="0 0 24 24"
		xmlns="http://www.w3.org/2000/svg"
	>
		{children}
	</svg>
);

/** Angle brackets: inline code. */
export const WordCodeIcon = memo(function WordCodeIcon(props: WordIconProps) {
	return (
		<WordSvg {...props}>
			<path d="M9 7 4 12l5 5M15 7l5 5-5 5" {...strokeProps} />
		</WordSvg>
	);
});

/** Two chain links: a link. */
export const WordLinkIcon = memo(function WordLinkIcon(props: WordIconProps) {
	return (
		<WordSvg {...props}>
			<path
				d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"
				{...strokeProps}
			/>
		</WordSvg>
	);
});

/** A marker pen over a colour bar, like FontColorIcon's bar. */
export const WordHighlightIcon = memo(function WordHighlightIcon({
	barColor,
	...props
}: WordIconProps & { barColor: string }) {
	return (
		<WordSvg {...props}>
			<path d="m7 15 8.5-8.5 2.5 2.5L9.5 17.5H7Z" {...strokeProps} />
			<rect
				x="4"
				y="20"
				width="16"
				height="2"
				rx="0.5"
				style={{ fill: barColor }}
			/>
		</WordSvg>
	);
});

/** A 3×3 grid: a table. */
export const WordTableIcon = memo(function WordTableIcon(props: WordIconProps) {
	return (
		<WordSvg {...props}>
			<rect x="3" y="4" width="18" height="16" rx="1.5" {...strokeProps} />
			<path d="M3 9.5h18M3 14.5h18M9 4v16M15 4v16" {...strokeProps} />
		</WordSvg>
	);
});

/** A frame with a hill and a sun: an image. */
export const WordImageIcon = memo(function WordImageIcon(props: WordIconProps) {
	return (
		<WordSvg {...props}>
			<rect x="3" y="4" width="18" height="16" rx="1.5" {...strokeProps} />
			<circle cx="9" cy="9.5" r="1.5" {...strokeProps} />
			<path d="m4 18 5-5 3.5 3.5L15 14l5 4.5" {...strokeProps} />
		</WordSvg>
	);
});
