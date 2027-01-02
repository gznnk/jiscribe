import type { ObjectFeatures } from "@jiscribe/doc";
import { isSingleBodyText, textStyleKeysOf } from "@jiscribe/doc";

/**
 * Whether the vertical alignment row is offered for a type, on the ObjectMenu and
 * the properties sidebar alike.
 *
 * A single body on a `"point"` geometry is the one text accepting `verticalAlign`
 * that never shows it: the box is measured from that text, leaving no slack to
 * move through. A named slot of such a type may have slack, its row taking the
 * height of a taller neighbour, which the features cannot rule out.
 *
 * @param features - The type's declaration; `geometry` and `text` are read
 * @returns False too for a type holding no text, and for a text accepting no `verticalAlign` (textStyleKeysOf)
 */
export const offersVerticalAlign = (features: ObjectFeatures): boolean =>
	textStyleKeysOf(features.text).includes("verticalAlign") &&
	!(features.geometry === "point" && isSingleBodyText(features.text));
