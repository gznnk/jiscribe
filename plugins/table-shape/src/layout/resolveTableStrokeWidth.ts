import { SHAPE_STYLE_FALLBACK } from "@jiscribe/canvas-sdk/doc";

import { TABLE_DOC_DEFAULTS } from "../schema/TableDoc";

/**
 * Width a table's rules and its border are drawn with, in world units: the same
 * three steps the drawing resolves its stroke through
 * (ObjectShapeStyleDefaultsRegistry). That keeps the measured cell as wide as
 * the drawn one, and the grips clear of the border as it is drawn.
 */
export const resolveTableStrokeWidth = (table: {
	readonly strokeWidth?: number;
}): number =>
	table.strokeWidth ??
	TABLE_DOC_DEFAULTS.strokeWidth ??
	SHAPE_STYLE_FALLBACK.strokeWidth;
