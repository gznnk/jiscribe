import { memo } from "react";

import {
	WARNING_GLYPH_SIZE,
	WarningGlyph,
} from "../../../rendering/layers/content/WarningGlyph";

type WarningIconProps = {
	width?: number;
	height?: number;
};

/**
 * Warning (triangle) icon. Hidden from assistive technology and without a
 * `<title>`, since it only repeats what the text or the label beside it says.
 */
const WarningIconComponent: React.FC<WarningIconProps> = ({
	width = WARNING_GLYPH_SIZE,
	height = WARNING_GLYPH_SIZE,
}) => {
	return (
		<svg
			width={width}
			height={height}
			viewBox={`0 0 ${WARNING_GLYPH_SIZE} ${WARNING_GLYPH_SIZE}`}
			fill="none"
			xmlns="http://www.w3.org/2000/svg"
			aria-hidden="true"
		>
			<WarningGlyph />
		</svg>
	);
};

export const WarningIcon = memo(WarningIconComponent);
