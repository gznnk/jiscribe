import {
	POLYGON_MIN_POINTS,
	PolygonFeatures,
} from "../../../model/objects/primitives/PolygonDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { validatePolyFields } from "../../../validators/fieldGroups/validatePolyFields";
import {
	validateFillStyleFields,
	validateStrokeStyleFields,
} from "../../../validators/fieldGroups/validateStyleFields";

export const validatePolygonDoc: ObjectDocValidator = (o, path) => [
	...validatePolyFields(o, path, POLYGON_MIN_POINTS, PolygonFeatures.curve),
	...validateStrokeStyleFields(o, path),
	...validateFillStyleFields(o, path),
];
