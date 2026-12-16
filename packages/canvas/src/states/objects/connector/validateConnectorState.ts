import { isCssSafeValue, isNumber, isObject } from "@jiscribe/basic-validators";
import { STROKE_WIDTH_MIN } from "@jiscribe/doc/model/objects/base/StrokeStyleDoc";
import {
	ConnectorFeatures,
	type ConnectorLabel,
	CONNECTOR_LABEL_TEXT_SLOT_ID,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { isConnectorRouting } from "@jiscribe/doc/model/objects/types/ConnectorRouting";
import { isStrokeDashType } from "@jiscribe/doc/model/objects/types/StrokeDashType";
import { isRichText } from "@jiscribe/doc/model/objects/types/text/RichText";
import { isTextAlign } from "@jiscribe/doc/model/objects/types/text/TextAlign";
import { FONT_SIZE_MIN } from "@jiscribe/doc/model/objects/types/text/TextBaseStyle";
import { isEmptyRichText } from "@jiscribe/doc/rules/text/rich/richText";

import type { ObjectStateValidator } from "../../registry/ObjectStateValidatorRegistry";
import { createPolyStateValidator } from "../utils/createPolyStateValidator";
import {
	hasOwnedEndpoint,
	hasValidFields,
	isValidColorValue,
	isValidEndpointRefState,
	numberRangeValidator,
	numberValidator,
	type StateFieldValidator,
	type StateRecord,
} from "../utils/validateStateUtils";

/**
 * The label slot's fields beyond `text`, keyed by the very type the Doc-side
 * table is (validateConnectorDoc), so a field the label gains has to be given a
 * check on both sides or fails to compile on both.
 *
 * Colors are the one place this is tighter than the Doc side rather than equal:
 * `isValidColorValue` also asks whether the value is a color, which the Doc side
 * cannot (it runs in Node too). Tighter is safe here — it can only refuse a
 * paste, never produce a doc that fails.
 */
const connectorLabelFieldValidators = {
	// position is a 0..1 fraction along the line (schema range).
	position: numberRangeValidator(0, 1),
	offset: isNumber,
	fontColor: isValidColorValue,
	fontFamily: isCssSafeValue,
	fontSize: numberValidator(FONT_SIZE_MIN),
	fontWeight: isCssSafeValue,
	fontStyle: isCssSafeValue,
	textDecoration: isCssSafeValue,
	// PROTOTYPE (word mode)
	highlight: isCssSafeValue,
	link: isCssSafeValue,
	code: isCssSafeValue,
	textAlign: isTextAlign,
	fill: isValidColorValue,
	stroke: isValidColorValue,
	strokeWidth: numberValidator(STROKE_WIDTH_MIN),
	strokeDashType: isStrokeDashType,
} as const satisfies Record<
	Exclude<keyof ConnectorLabel, "text">,
	StateFieldValidator
>;

/**
 * Validates what the connector's text (`ConnectorState.text`) holds beyond a
 * `"pathLabel"` text's, which the poly validator checks off `features.text`
 * (isValidTextStyleState: each slot's styling and its runs' as a shape's slot is
 * checked): exactly the one slot `label`, its text one body (a string or runs,
 * never rows), the doc label's other fields each checked when present, and no
 * label without characters holding a placement (`position` / `offset`), which
 * the state never does (see ConnectorState). A field the label has no use for
 * passes, as it does on a shape's slot; the mapper drops it on save
 * (CONNECTOR_LABEL_KEYS).
 *
 * Every field is held as strictly as the Doc side holds it, or more: this is the
 * clipboard boundary, so anything it accepts must also survive re-parse. A looser check
 * (plain `isString` on colors, unbounded `position`) would let a pasted label carry
 * `stroke: "red;}…"` (CSS injection) or `position: 5` through `commit`, producing a
 * `.jis` that fails the Doc validator on the next open.
 */
export const isValidConnectorTextState = (text: unknown): boolean => {
	if (!isObject(text)) {
		return false;
	}
	const slots = text as StateRecord;
	if (
		Object.keys(slots).length !== 1 ||
		!Object.prototype.hasOwnProperty.call(slots, CONNECTOR_LABEL_TEXT_SLOT_ID)
	) {
		return false;
	}
	const slot = slots[CONNECTOR_LABEL_TEXT_SLOT_ID];
	if (!isObject(slot)) {
		return false;
	}
	const record = slot as StateRecord;
	return (
		isRichText(record.text) &&
		(!isEmptyRichText(record.text) ||
			(record.position === undefined && record.offset === undefined)) &&
		hasValidFields(record, connectorLabelFieldValidators)
	);
};

/**
 * Connector-specific checks beyond the feature-driven groups: optional routing,
 * the label's slot, and both endpoints (present objects, valid refs, at least
 * one owned). A top-level `label` is refused: the state holds the label only in
 * its slot, so the fields of one there would be dropped without a word.
 */
const isValidConnectorExtras = (o: StateRecord): boolean =>
	// routing is optional. When specified, only known values (straight | orthogonal) are allowed.
	(o.routing === undefined || isConnectorRouting(o.routing)) &&
	isValidConnectorTextState(o.text) &&
	!Object.prototype.hasOwnProperty.call(o, "label") &&
	isObject(o.source) &&
	isObject(o.target) &&
	isValidEndpointRefState(o.source) &&
	isValidEndpointRefState(o.target) &&
	hasOwnedEndpoint(o.source, o.target);

/**
 * Validates a ConnectorState (Poly-family common logic generated from features,
 * plus the connector extras above). `points` holds only intermediate waypoints
 * while the endpoints are held by source/target, so an empty array is allowed
 * (minPoints 0, corresponding to the Doc-side `validateWaypointFields`); the
 * invariant requires at least one of the endpoints to be owned.
 */
export const isValidConnectorState: ObjectStateValidator =
	createPolyStateValidator(ConnectorFeatures, 0, isValidConnectorExtras);
