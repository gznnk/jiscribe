import { AUTO_COLOR } from "@jiscribe/doc";

import { resolveAutoColor } from "../../../../rendering/objects/utils/resolveAutoColor";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { StrokeStyleState } from "../../../../states/objects/base/StrokeStyleState";
import { blankTextSlots } from "../../../../states/objects/types/TextSlots";
import { textSlotsOf } from "../../../utils/textSlotsOf";

/** Uniform thin outline for the drawing ghost, independent of the shape's real strokeWidth. */
export const PREVIEW_STROKE_WIDTH = 1.5;

/**
 * The ghost's stroke color: the color the placed shape's stroke will show
 * (auto → theme foreground). May hold `var(--jiscribe-*)`, so apply it via CSS.
 *
 * @param stroke - The shape's `stroke` field; anything but a string counts as auto
 */
export const resolveGhostStroke = (stroke: unknown): string =>
	resolveAutoColor(typeof stroke === "string" ? stroke : AUTO_COLOR, "ink");

/**
 * Recolor a real object state into the drawing ghost look so the shape's
 * own component can render the preview. The stroke matches the color that will
 * be applied after placement (auto → theme foreground); the fill is a
 * translucent tint of that stroke, and text is blanked so no overlay shows.
 */
export const ghostifyPreviewState = (state: ObjectState): ObjectState => {
	const stroke = resolveGhostStroke((state as StrokeStyleState).stroke);
	const text = textSlotsOf(state);
	return {
		...state,
		stroke,
		fill: `color-mix(in srgb, ${stroke} 18%, transparent)`,
		strokeWidth: PREVIEW_STROKE_WIDTH,
		strokeDashType: "solid",
		// Emptied slot by slot: a text-less shape must not gain a text field.
		...(text ? { text: blankTextSlots(text) } : {}),
	} as ObjectState;
};
