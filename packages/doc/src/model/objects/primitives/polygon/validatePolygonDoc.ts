import { POLYGON_MIN_POINTS } from "./PolygonDoc";
import { validatePolyFields } from "../../validators/fieldGroups/validatePolyFields";
import {
	validateFillStyleFields,
	validateStrokeStyleFields,
} from "../../validators/fieldGroups/validateStyleFields";
import type { ObjectDocValidator } from "../../validators/ObjectDocValidator";

export const validatePolygonDoc: ObjectDocValidator = (o, path) => [
	...validatePolyFields(o, path, POLYGON_MIN_POINTS),
	...validateStrokeStyleFields(o, path),
	...validateFillStyleFields(o, path),
];
