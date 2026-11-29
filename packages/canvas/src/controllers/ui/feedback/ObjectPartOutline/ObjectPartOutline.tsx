import type { Rect } from "@jiscribe/geometry";
import { memo } from "react";

import { theme } from "../../../../foundation/theme/themeTokens";
import type { ObjectPartPlacementTransform } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import { createSvgTransform } from "../../../../rendering/objects/utils/createSvgTransform";
import { SELECTION_OUTLINE_WIDTH } from "../utils/selectionOutline";

type ObjectPartOutlineProps = {
	/** The part's box, in the coordinates `transform` carries to world coordinates (ObjectPartKindRegistry.resolvePlacement). */
	region: Rect;
	/** The transform the box is drawn under: the owner's, or the identity for a box in world coordinates. */
	transform: ObjectPartPlacementTransform;
	/** Whether the box is tinted inside as well as outlined; false while a text edit is open, the tint lying under the caret and the text selection. */
	filled: boolean;
};

/**
 * The tint inside a picked part's box: the accent faded to a wash the part's own
 * fill and text still read through.
 */
const PART_SELECTION_FILL = `color-mix(in srgb, ${theme.handleAccent} 18%, transparent)`;

/**
 * Outlines one sub-part inside its object, in place of the object's own selection
 * outline (SelectionOverlay), to show that the selection has stepped one level in.
 * The box is the type's own answer for that part, so a text slot's outline sits
 * exactly where the slot's text is drawn. It is tinted inside too: the outlines
 * of a run of cells otherwise trace the table's own rules, and the extent of the
 * pick is lost among them.
 */
const ObjectPartOutlineComponent: React.FC<ObjectPartOutlineProps> = ({
	region,
	transform,
	filled,
}) => {
	const { scaleX, scaleY, rotation, cx, cy } = transform;
	const svgTransform = createSvgTransform(scaleX, scaleY, rotation, cx, cy);

	return (
		<rect
			x={region.x}
			y={region.y}
			width={region.width}
			height={region.height}
			transform={svgTransform}
			// Tells a part's box from an object outline, which is drawn the same way.
			data-testid="part-outline"
			strokeWidth={SELECTION_OUTLINE_WIDTH}
			pointerEvents="none"
			// The color may hold var(--jiscribe-*), so it is applied via style.
			style={{
				fill: filled ? PART_SELECTION_FILL : "none",
				stroke: theme.handleAccent,
			}}
		/>
	);
};

export const ObjectPartOutline = memo(ObjectPartOutlineComponent);
