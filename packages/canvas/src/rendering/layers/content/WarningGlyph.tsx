import { memo } from "react";

/** Width and height of the box {@link WarningGlyph} is drawn in, from the origin. */
export const WARNING_GLYPH_SIZE = 24;

/** The warning triangle, in `currentColor`: an SVG fragment for an icon or a mark in the drawing. */
const WarningGlyphComponent: React.FC = () => (
	<>
		<path
			d="M12 4 21 20H3Z"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinejoin="round"
		/>
		<path
			d="M12 10v4.5"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
		/>
		<circle cx="12" cy="17.25" r="1.1" fill="currentColor" />
	</>
);

export const WarningGlyph = memo(WarningGlyphComponent);
