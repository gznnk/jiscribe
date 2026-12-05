import { isNumber } from "@jiscribe/basic-validators";

import {
	FIGURE_MIN_HEIGHT,
	FigureFeatures,
} from "../../../model/objects/primitives/FigureDoc";
import type { SemanticDiagnostic } from "../../../model/types/SemanticDiagnostic";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { validateRequiredNumber } from "../../../validators/fields/fieldValidators";
import { createFrameDocValidator } from "../../createFrameDocValidator";

/**
 * `width` greater than 0. Any such number will do: the flow holding the figure sets
 * it to its inner width on every read (layoutFlows).
 */
const validateFigureWidth = (
	o: Record<string, unknown>,
	path: string,
): SemanticDiagnostic[] => {
	const numberDiagnostics = validateRequiredNumber(o, path, "width");
	if (numberDiagnostics.length > 0 || (isNumber(o.width) && o.width > 0)) {
		return numberDiagnostics;
	}
	return [{ path: `${path}.width`, message: "must be > 0", severity: "error" }];
};

/**
 * The fields a figure carries on top of its point geometry: a `width` greater than 0
 * and a `height` of at least {@link FIGURE_MIN_HEIGHT}.
 */
const validateFigureFields: ObjectDocValidator = (o, path) => [
	...validateFigureWidth(o, path),
	...validateRequiredNumber(o, path, "height", FIGURE_MIN_HEIGHT),
];

/**
 * Validates a FigureDoc's own fields. The `children` array, what may sit in it and
 * where a figure may sit are structure, checked by checkStructure.
 */
export const validateFigureDoc: ObjectDocValidator = createFrameDocValidator(
	FigureFeatures,
	validateFigureFields,
);
