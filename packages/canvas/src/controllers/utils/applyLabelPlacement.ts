import {
	CONNECTOR_LABEL_DEFAULTS,
	type ConnectorLabel,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { PRECISION } from "@jiscribe/doc/model/objects/utils/precision";
import { roundToDecimal } from "@jiscribe/geometry";

import type { ConnectorLabelPlacement } from "../../rendering/objects/connector/geometry/label/calcConnectorLabelPlacement";

/** Decimal places for label.position (a 0..1 ratio; 4 ≒ sub-pixel on paths up to ~10k px). */
const LABEL_POSITION_PRECISION = 4;

/**
 * Returns the label with its placement replaced by a rounded, document-safe
 * `placement`.
 *
 * `position` is clamped to [0, 1] because the state validator rejects anything
 * outside it. A key that lands back on its default is dropped rather than
 * written, so returning the label to the midpoint restores the original
 * document shape (`-0 === 0`, so a negative zero offset is dropped too).
 * The text and the style keys are carried over untouched.
 *
 * @param label The label's slot (`ConnectorState.text.label`) to rebase; only `position` / `offset` are replaced
 * @param placement Raw placement from calcConnectorLabelPlacement (unrounded,
 *   `position` possibly outside [0, 1])
 */
export const applyLabelPlacement = (
	label: ConnectorLabel,
	placement: ConnectorLabelPlacement,
): ConnectorLabel => {
	const position = roundToDecimal(
		Math.min(1, Math.max(0, placement.position)),
		LABEL_POSITION_PRECISION,
	);
	const offset = roundToDecimal(placement.offset, PRECISION.COORDINATE);

	const { position: _prevPosition, offset: _prevOffset, ...rest } = label;
	return {
		...rest,
		...(position === CONNECTOR_LABEL_DEFAULTS.position ? {} : { position }),
		...(offset === CONNECTOR_LABEL_DEFAULTS.offset ? {} : { offset }),
	};
};

/**
 * The slot fields a text edit writes alongside the text
 * (TextEditDraft.slotFieldsAlongsideText) that place a label being created:
 * `placement` rounded and clamped as {@link applyLabelPlacement} writes it, a key
 * that lands on its default left out, so the label reads the default.
 *
 * @param placement Raw placement from calcConnectorLabelPlacement
 * @returns `{ position, offset }`, either key absent when it is its default
 *   (`{}` for a placement on both defaults)
 */
export const createLabelPlacementSlotFields = (
	placement: ConnectorLabelPlacement,
): Pick<ConnectorLabel, "position" | "offset"> => {
	const { text: _placedText, ...placementFields } = applyLabelPlacement(
		{ text: "" },
		placement,
	);
	return placementFields;
};
