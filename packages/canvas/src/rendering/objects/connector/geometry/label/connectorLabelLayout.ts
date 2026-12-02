import {
	CONNECTOR_LABEL_DEFAULTS,
	type ConnectorLabel,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { RichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import { calcTextBlockSize } from "@jiscribe/doc/rules/text/block/calcTextBlockSize";
import type { TextMeasureFont } from "@jiscribe/doc/rules/text/measure/TextMeasureFont";
import type { Point, Rect } from "@jiscribe/geometry";

import { calcConnectorLabelAnchor } from "./calcConnectorLabelAnchor";

/** The label's font, in the shape the shared measurement takes it (see TextMeasureFont). */
export type ConnectorLabelFont = TextMeasureFont;

export type ConnectorLabelBox = { width: number; height: number };

/**
 * Compute the label box dimensions (including padding).
 *
 * The label is laid out as authored (calcTextBlockSize): it grows sideways with
 * the longest line and breaks only where the author typed a newline, so a long
 * label runs alongside its connector rather than stacking up over it. Nothing
 * wraps, which is what lets the height follow from the lines alone.
 *
 * @param text - The label, runs included; an empty one still yields the minimum box, which is what the editor opens on
 * @param font - Font the label is drawn with, which each run overrides where it sets a field; a family other than the drawn one skews the width
 * @param borderWidth - Stroke of the label's own border in world units, added on all four sides because the border-box eats into the inner area; 0 for a borderless label
 * @returns The box size in world units, padding and border included
 */
export const calcConnectorLabelBox = (
	text: RichText,
	font: ConnectorLabelFont,
	borderWidth = 0,
): ConnectorLabelBox => {
	const border = borderWidth * 2;
	const { width, height } = calcTextBlockSize(text, font);
	return { width: width + border, height: height + border };
};

/**
 * Label box dimensions for a stored label, resolving the style defaults the
 * renderer applies (see CONNECTOR_LABEL_DEFAULTS).
 *
 * The single derivation of the box's size, for the renderer and every reader
 * that has to agree with what it draws (the connector's extent, the picked
 * label's box, the label drag's alignment, auto layout); placed with
 * {@link calcConnectorLabelRect}.
 *
 * @param label - The label's slot (`ConnectorState.text.label`); an omitted
 *   `fontFamily` / `fontSize` / `fontWeight` / `fontStyle` falls back to
 *   CONNECTOR_LABEL_DEFAULTS, each run's own font overrides it for its
 *   characters, an omitted `strokeWidth` means no border, and empty text still
 *   yields the minimum box
 */
export const resolveConnectorLabelBox = (
	label: Pick<
		ConnectorLabel,
		| "text"
		| "fontSize"
		| "fontFamily"
		| "fontWeight"
		| "fontStyle"
		| "strokeWidth"
	>,
): ConnectorLabelBox =>
	calcConnectorLabelBox(
		label.text,
		{
			fontSize: label.fontSize ?? CONNECTOR_LABEL_DEFAULTS.fontSize,
			fontFamily: label.fontFamily ?? CONNECTOR_LABEL_DEFAULTS.fontFamily,
			fontWeight: label.fontWeight ?? CONNECTOR_LABEL_DEFAULTS.fontWeight,
			fontStyle: label.fontStyle ?? CONNECTOR_LABEL_DEFAULTS.fontStyle,
		},
		label.strokeWidth ?? 0,
	);

/**
 * Where a label box lies in world coordinates: centered on its anchor and never
 * rotated, which is how the label is drawn.
 *
 * @param anchor - The label's anchor on the path (calcConnectorLabelAnchor), world coordinates
 * @param labelBox - The box size (resolveConnectorLabelBox), world units
 * @returns The box as a top-left corner plus size
 */
export const calcConnectorLabelRect = (
	anchor: Point,
	labelBox: ConnectorLabelBox,
): Rect => ({
	x: anchor.x - labelBox.width / 2,
	y: anchor.y - labelBox.height / 2,
	width: labelBox.width,
	height: labelBox.height,
});

/**
 * Where a stored label's anchor lies on a resolved path: its own `position` /
 * `offset` read the way the renderer reads them (calcConnectorLabelAnchor).
 *
 * @param pathPoints - The resolved path, source → waypoints → target, world coordinates
 * @param label - The label's slot; an omitted `position` / `offset` falls back to CONNECTOR_LABEL_DEFAULTS
 * @returns The anchor in world coordinates; null for an empty path
 */
export const resolveConnectorLabelAnchor = (
	pathPoints: readonly Point[],
	label: Pick<ConnectorLabel, "position" | "offset">,
): Point | null =>
	calcConnectorLabelAnchor(pathPoints, label.position, label.offset);

/**
 * Where a stored label's box lies in world coordinates, border included: its
 * measured size (resolveConnectorLabelBox) centered on `anchor`
 * (calcConnectorLabelRect). Measures the text once per call.
 *
 * @param anchor - The label's anchor (resolveConnectorLabelAnchor), world coordinates
 * @param label - The label's slot; its text and the fields that size the box are read
 * @returns The box as a top-left corner plus size
 */
export const resolveConnectorLabelRect = (
	anchor: Point,
	label: Parameters<typeof resolveConnectorLabelBox>[0],
): Rect => calcConnectorLabelRect(anchor, resolveConnectorLabelBox(label));
