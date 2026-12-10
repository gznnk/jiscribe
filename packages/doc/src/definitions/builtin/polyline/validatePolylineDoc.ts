import {
	POLYLINE_MIN_POINTS,
	PolylineFeatures,
} from "../../../model/objects/primitives/PolylineDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { validatePolyFields } from "../../../validators/fieldGroups/validatePolyFields";
import {
	validateArrowFields,
	validateStrokeStyleFields,
} from "../../../validators/fieldGroups/validateStyleFields";

export const validatePolylineDoc: ObjectDocValidator = (o, path) => [
	...validatePolyFields(o, path, POLYLINE_MIN_POINTS, PolylineFeatures.curve),
	...validateStrokeStyleFields(o, path),
	...validateArrowFields(o, path),
];
