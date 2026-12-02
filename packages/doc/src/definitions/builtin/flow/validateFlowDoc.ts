import { isNumber } from "@jiscribe/basic-validators";

import {
	calcFlowMinWidth,
	FLOW_MIN_INNER_WIDTH,
	FLOW_MIN_WIDTH,
	FlowFeatures,
} from "../../../model/objects/primitives/FlowDoc";
import type { SemanticDiagnostic } from "../../../model/types/SemanticDiagnostic";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import {
	validateOptionalNumber,
	validateRequiredNumber,
} from "../../../validators/fields/fieldValidators";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/**
 * `padding` of 0 or more, small enough for the width (calcFlowMinWidth). The upper
 * bound is judged only against a width that is itself a number at least the
 * minimum, so a bad width is reported once, as itself.
 */
const validateFlowPadding = (
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] => {
	const lowerBoundDiagnostics = validateOptionalNumber(o, path, "padding", 0);
	if (
		lowerBoundDiagnostics.length > 0 ||
		!isNumber(o.padding) ||
		!isNumber(o.width) ||
		o.width < FLOW_MIN_WIDTH
	) {
		return lowerBoundDiagnostics;
	}
	const minWidth = calcFlowMinWidth(o.padding);
	return o.width < minWidth
		? [
				{
					path: `${path}.padding`,
					message: `must leave ${FLOW_MIN_INNER_WIDTH} between the sides: a padding of ${o.padding} needs a width of at least ${minWidth}, not ${o.width}`,
					severity: "error",
				},
			]
		: [];
};

/**
 * The fields a flow carries on top of its point geometry: `width` at least
 * {@link FLOW_MIN_WIDTH}, an optional `height`, `padding` and `gap` of 0 or more.
 * Nothing about the height's value is checked past that, the height being worked out
 * on every read (layoutFlows).
 */
const validateFlowFields: ObjectDocValidator = (o, path) => [
	...validateRequiredNumber(o, path, "width", FLOW_MIN_WIDTH),
	...validateOptionalNumber(o, path, "height", 0),
	...validateFlowPadding(o, path),
	...validateOptionalNumber(o, path, "gap", 0),
];

/**
 * Validates a FlowDoc's own fields. The `children` array and what may sit in it are
 * structure, checked by checkStructure.
 */
export const validateFlowDoc: ObjectDocValidator = createFrameDocValidator(
	FlowFeatures,
	validateFlowFields,
);
