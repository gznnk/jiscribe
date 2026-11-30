import { POLYGON_MIN_POINTS } from "../../../model/objects/primitives/polygon/PolygonDoc";
import type { ObjectDocValidator } from "../../../plugin/ObjectDocValidator";
import { validatePolyFields } from "../../../validators/fieldGroups/validatePolyFields";
import {
	validateFillStyleFields,
	validateStrokeStyleFields,
} from "../../../validators/fieldGroups/validateStyleFields";

export const validatePolygonDoc: ObjectDocValidator = (o, path) => [
	...validatePolyFields(o, path, POLYGON_MIN_POINTS),
	...validateStrokeStyleFields(o, path),
	...validateFillStyleFields(o, path),
];
