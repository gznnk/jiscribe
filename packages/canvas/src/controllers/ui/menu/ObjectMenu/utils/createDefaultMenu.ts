import type { ObjectFeatures } from "@jiscribe/doc";
import {
	acceptsTextEmphasisStyle,
	hasLabelFill,
	textStyleKeysOf,
} from "@jiscribe/doc";

import { offersVerticalAlign } from "../../utils/offersVerticalAlign";
import type { ObjectMenuItem, ObjectMenuSection } from "../ObjectMenuTypes";

/**
 * Derives the default ObjectMenu sections from an object type's ObjectFeatures,
 * used when a definition omits `menu` (see ObjectTypeDefinition).
 *
 * The `textFormat` item writes the emphasis fields and the marks of the runs (a
 * highlight, a link), so it is offered only to a text type that accepts the
 * emphasis fields ({@link acceptsTextEmphasisStyle}), the one refusing them
 * (`"source"`) having no runs to mark either; `font` stays either way, carrying
 * fields every text type takes.
 *
 * A `text: "label"` type (hasLabelFill) gets its caption's background under `label-style`, the
 * section id a connector's label background sits under too, so the merge across
 * selected types keeps it for every type offering it there. The alignment item
 * follows the fields the text accepts ({@link textStyleKeysOf}): none for a text
 * taking no `textAlign`, and no vertical row where {@link offersVerticalAlign}
 * says no.
 */
export const createDefaultMenu = (
	features: ObjectFeatures,
): ObjectMenuSection[] => {
	const sections: ObjectMenuSection[] = [];

	if (features.arrow) {
		sections.push({ id: "arrowHead", items: [{ type: "arrowHead" }] });
	}
	if (features.stroke && !features.fill) {
		sections.push({
			id: "line",
			items: [{ type: "lineColor" }, { type: "lineStyle" }],
		});
	}
	if (features.fill) {
		const items: ObjectMenuItem[] = [{ type: "backgroundColor" }];
		if (features.stroke) {
			items.push(
				{ type: "borderColor" },
				{ type: "borderStyle", radius: !!features.radius },
			);
		}
		sections.push({ id: "style", items });
	}
	if (hasLabelFill(features.text)) {
		sections.push({
			id: "label-style",
			items: [{ type: "labelBackgroundColor" }],
		});
	}
	if (features.text) {
		const textStyleKeys = textStyleKeysOf(features.text);
		const items: ObjectMenuItem[] = [{ type: "font" }];
		if (acceptsTextEmphasisStyle(features.text)) {
			items.push({ type: "textFormat" });
		}
		if (textStyleKeys.includes("textAlign")) {
			items.push(
				offersVerticalAlign(features)
					? { type: "textAlignment" }
					: { type: "textAlignment", vertical: false },
			);
		}
		sections.push({ id: "text", items });
	}

	return sections;
};
