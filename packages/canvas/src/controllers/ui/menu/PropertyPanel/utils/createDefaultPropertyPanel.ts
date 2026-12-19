import type { ObjectFeatures } from "@jiscribe/doc";
import {
	isUnturnableFrame,
	readTransformFeatures,
	acceptsTextEmphasisStyle,
	hasLabelFill,
	textStyleKeysOf,
} from "@jiscribe/doc";

import { hasSelectedLabelText } from "../../utils/hasSelectedLabelText";
import { PROPERTY_PANEL_SECTIONS } from "../propertyPanelSections";
import type {
	PropertyPanelItem,
	PropertyPanelSection,
} from "../PropertyPanelTypes";

/**
 * Derives the default properties-sidebar sections from an object type's
 * ObjectFeatures, used when a definition omits `propertyPanel` (see
 * ObjectTypeDefinition).
 *
 * The two switches the features cannot answer for are not here: auto height is
 * offered per type by `supportsAutoHeight` and inserted at registration
 * (applyObjectDefinition), and the text-layout switch belongs to the `text` type
 * alone, which declares it. Neither has a counterpart in the ObjectMenu.
 *
 * @param features - The type's declaration; `transform`, `geometry`, `fill`, `stroke`, `radius`, `arrow` and `text` are read
 * @returns The sections in display order, each labelled with the English wording
 *   its message key carries; the layout section, offered for a type declaring
 *   `turnAndFlip` or `aspectLock` and for any type whose geometry is not `"poly"`,
 *   `"route"` or `"none"`, holds the position row, the size row unless the geometry
 *   is `"point"`, the rotation row for a type declaring `turnAndFlip` and the
 *   aspect-lock row for one declaring `aspectLock` whose geometry is not `"point"`;
 *   the text section leaves the format row out for a type accepting no emphasis
 *   field ({@link acceptsTextEmphasisStyle}) and an alignment row out for a type
 *   whose text takes no such field ({@link textStyleKeysOf}), and a
 *   `text: "label"` type (hasLabelFill) gets its caption's background under
 *   `label-style` ahead of the text section
 */
export const createDefaultPropertyPanel = (
	features: ObjectFeatures,
): PropertyPanelSection[] => {
	const sections: PropertyPanelSection[] = [];

	const { turnAndFlip, aspectLock } = readTransformFeatures(features);
	// A polygon, a polyline or a connector is placed by its points and a group
	// by what it holds, so without a turn or a lock to state they get no section;
	// a frame type that never turns (isUnturnableFrame) still has a position.
	if (turnAndFlip || aspectLock || isUnturnableFrame(features)) {
		// A point's box is measured from its content, so neither a stated size nor
		// the aspect-ratio lock would govern anything, whatever it declares; it
		// still sits and turns somewhere.
		const takesStatedSize = features.geometry !== "point";
		const items: PropertyPanelItem[] = [
			{ type: "position" },
			...(takesStatedSize ? [{ type: "size" } as const] : []),
			...(turnAndFlip ? [{ type: "rotation" } as const] : []),
			...(takesStatedSize && aspectLock
				? [{ type: "lockAspectRatio" } as const]
				: []),
		];
		sections.push({ ...PROPERTY_PANEL_SECTIONS.layout, items });
	}
	if (features.fill) {
		sections.push({
			...PROPERTY_PANEL_SECTIONS.fill,
			items: [{ type: "fill" }, { type: "fillOpacity" }],
		});
	}
	if (features.stroke) {
		const items: PropertyPanelItem[] = [
			{ type: "strokeColor" },
			{ type: "strokeWidth" },
			{ type: "strokeDashType" },
			{ type: "strokeOpacity" },
		];
		if (features.fill) {
			if (features.radius) {
				items.push({ type: "radius" });
			}
			sections.push({ ...PROPERTY_PANEL_SECTIONS.stroke, items });
		} else {
			sections.push({ ...PROPERTY_PANEL_SECTIONS.line, items });
		}
	}
	if (features.arrow) {
		sections.push({
			...PROPERTY_PANEL_SECTIONS.arrow,
			items: [{ type: "arrowHeads" }],
		});
	}
	if (hasLabelFill(features.text)) {
		// The section is offered only while there is a caption to paint, so its
		// heading does not stand over a row that draws nothing.
		sections.push({
			...PROPERTY_PANEL_SECTIONS.labelStyle,
			isShown: hasSelectedLabelText,
			items: [{ type: "labelBackgroundColor" }],
		});
	}
	if (features.text) {
		const textStyleKeys = textStyleKeysOf(features.text);
		const items: PropertyPanelItem[] = [
			{ type: "fontFamily" },
			{ type: "fontSize" },
			{ type: "fontColor" },
			// The row writes the emphasis fields and nothing else, so a type that
			// accepts none of them has no use for it.
			...(acceptsTextEmphasisStyle(features.text)
				? [{ type: "textFormat" } as PropertyPanelItem]
				: []),
		];
		if (textStyleKeys.includes("textAlign")) {
			items.push({ type: "textAlign" });
		}
		// A point's height is measured from its own text, so no vertical value has
		// slack to move through; the horizontal row stays because a short line
		// still shifts inside the box its longest line widened.
		if (
			features.geometry !== "point" &&
			textStyleKeys.includes("verticalAlign")
		) {
			items.push({ type: "verticalAlign" });
		}
		sections.push({ ...PROPERTY_PANEL_SECTIONS.text, items });
	}

	return sections;
};
