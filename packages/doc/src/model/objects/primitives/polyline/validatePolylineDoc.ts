import { POLYLINE_MIN_POINTS } from "./PolylineDoc";
import { validatePolyFields } from "../../validators/fieldGroups/validatePolyFields";
import {
	validateArrowFields,
	validateStrokeStyleFields,
} from "../../validators/fieldGroups/validateStyleFields";
import type { ObjectDocValidator } from "../../validators/ObjectDocValidator";

export const validatePolylineDoc: ObjectDocValidator = (o, path) => [
	...validatePolyFields(o, path, POLYLINE_MIN_POINTS),
	...validateStrokeStyleFields(o, path),
	...validateArrowFields(o, path),
];
