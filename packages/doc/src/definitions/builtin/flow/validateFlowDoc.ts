import { isNumber } from "@jiscribe/basic-validators";

import {
	FLOW_MIN_INNER_WIDTH,
	FLOW_MIN_WIDTH,
	FlowFeatures,
} from "../../../model/objects/primitives/FlowDoc";
import type { SemanticDiagnostic } from "../../../model/types/SemanticDiagnostic";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { validateGeometryFields } from "../../../validators/fieldGroups/validateGeometryFields";
import { validateFillStyleFields } from "../../../validators/fieldGroups/validateStyleFields";
import { validateOptionalNumber } from "../../../validators/fields/fieldValidators";

/** `width` at least {@link FLOW_MIN_WIDTH}; a non-number is the geometry check's to report. */
const validateFlowWidth = (
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] =>
	isNumber(o.width) && o.width < FLOW_MIN_WIDTH
		? [
				{
					path: `${path}.width`,
					message: `must be >= ${FLOW_MIN_WIDTH}`,
					severity: "error",
				},
			]
		: [];

/**
 * `padding` from 0 to `(width - FLOW_MIN_INNER_WIDTH) / 2`. The upper bound is
 * judged only against a width that is itself a number at least the minimum, so
 * a bad width is reported once, as itself.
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
	const maxPadding = (o.width - FLOW_MIN_INNER_WIDTH) / 2;
	return o.padding > maxPadding
		? [
				{
					path: `${path}.padding`,
					message: `must be <= ${maxPadding} ((width - ${FLOW_MIN_INNER_WIDTH}) / 2 for a width of ${o.width})`,
					severity: "error",
				},
			]
		: [];
};

/**
 * Validates a FlowDoc's own fields. `height` may be left out whatever the
 * type's text says, the height being derived on every read (settleFlows); the
 * `children` array and what may sit in it are structure, checked by
 * checkStructure.
 */
export const validateFlowDoc: ObjectDocValidator = (o, path) => [
	...validateGeometryFields(o, path, FlowFeatures.geometry, true),
	...validateFlowWidth(o, path),
	...validateFlowPadding(o, path),
	...validateOptionalNumber(o, path, "gap", 0),
	...validateFillStyleFields(o, path),
];
