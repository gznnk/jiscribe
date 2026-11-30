import { POLYLINE_MIN_POINTS } from "../../../model/objects/primitives/polyline/PolylineDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { validatePolyFields } from "../../../validators/fieldGroups/validatePolyFields";
import {
	validateArrowFields,
	validateStrokeStyleFields,
} from "../../../validators/fieldGroups/validateStyleFields";

export const validatePolylineDoc: ObjectDocValidator = (o, path) => [
	...validatePolyFields(o, path, POLYLINE_MIN_POINTS),
	...validateStrokeStyleFields(o, path),
	...validateArrowFields(o, path),
];
