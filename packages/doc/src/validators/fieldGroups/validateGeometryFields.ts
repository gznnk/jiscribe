import {
	validatePolyFields,
	validateWaypointFields,
} from "./validatePolyFields";
import type { GeometryType } from "../../model/objects/types/GeometryType";
import { GEOMETRY_SIZE_MIN } from "../../model/objects/types/GeometryType";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import {
	validateOptionalNumber,
	validateRequiredNumber,
} from "../fields/fieldValidators";

/**
 * One geometry coordinate field's check, given the name it is written under and
 * whether this type may leave `height` out.
 */
type GeometryFieldValidator = (
	o: Record<string, unknown>,
	path: string,
	key: string,
	autoHeight: boolean,
) => SemanticDiagnostic[];

/** A coordinate that may be anywhere on the axis. */
const validateCoordinate: GeometryFieldValidator = (o, path, key) =>
	validateRequiredNumber(o, path, key);

/** An extent, which cannot be negative (`GEOMETRY_SIZE_MIN`). */
const validateExtent: GeometryFieldValidator = (o, path, key) =>
	validateRequiredNumber(o, path, key, GEOMETRY_SIZE_MIN);

/**
 * A rect's height. A type whose box holds its text may leave it out, the height
 * then following the text (see supportsAutoHeight); every other type owes one.
 */
const validateRectHeight: GeometryFieldValidator = (
	o,
	path,
	key,
	autoHeight,
) =>
	autoHeight
		? validateOptionalNumber(o, path, key, GEOMETRY_SIZE_MIN)
		: validateRequiredNumber(o, path, key, GEOMETRY_SIZE_MIN);

/** One geometry field: its check, and whether it holds the geometry's size. */
type GeometryField = {
	/** The check the field's value goes through. */
	validate: GeometryFieldValidator;
	/** Whether the field is an extent (a width, a height, a radius), bounded by `GEOMETRY_SIZE_MIN`. */
	isExtent: boolean;
};

const COORDINATE_FIELD: GeometryField = {
	validate: validateCoordinate,
	isExtent: false,
};

const EXTENT_FIELD: GeometryField = {
	validate: validateExtent,
	isExtent: true,
};

/**
 * The coordinate fields each geometry holds, keyed by field name so that the one
 * declaration answers what to validate, which names the geometry occupies
 * (see {@link collectGeometryKeys}) and which of them hold its size (see
 * {@link collectGeometryExtentKeys}). One entry per GeometryType, so a geometry
 * added to the union has to declare its fields here. `point` stores a position
 * only: its box comes from the content, so the doc has no width/height to check.
 * The insertion order is the order the diagnostics come out in.
 */
const geometryFields: Record<
	GeometryType,
	Readonly<Record<string, GeometryField>>
> = {
	none: {},
	rect: {
		x: COORDINATE_FIELD,
		y: COORDINATE_FIELD,
		width: EXTENT_FIELD,
		height: { validate: validateRectHeight, isExtent: true },
	},
	ellipse: {
		cx: COORDINATE_FIELD,
		cy: COORDINATE_FIELD,
		rx: EXTENT_FIELD,
		ry: EXTENT_FIELD,
	},
	// The built-in poly and route types check their own vertices, and a plugin's
	// type declares neither (checkPluginObjectDefinition); the entries still name
	// the field each geometry occupies.
	poly: {
		points: {
			validate: (o, path) => validatePolyFields(o, path, 2),
			isExtent: false,
		},
	},
	route: {
		points: {
			validate: (o, path) => validateWaypointFields(o, path),
			isExtent: false,
		},
	},
	point: {
		x: COORDINATE_FIELD,
		y: COORDINATE_FIELD,
	},
};

/**
 * The field names a geometry occupies on the doc, which the accepted-name set is
 * built from — a name the geometry writes is not one the type has to declare.
 *
 * @param geometry - The type's `features.geometry`; `"none"` yields an empty array
 * @returns The names in the order they are validated in, a fresh array
 */
export const collectGeometryKeys = (
	geometry: GeometryType,
): readonly string[] => Object.keys(geometryFields[geometry]);

/**
 * The doc fields that hold a geometry's size: a rect's `width` / `height`, an
 * ellipse's `rx` / `ry`.
 *
 * @param geometry - The type's `features.geometry`; `"none"`, `"poly"`, `"route"`
 *   and `"point"` store no size of their own and yield an empty array. A rect's
 *   `height` is listed even though an auto-height type may leave it out
 * @returns The names in declaration order, a fresh array
 */
export const collectGeometryExtentKeys = (
	geometry: GeometryType,
): readonly string[] =>
	Object.entries(geometryFields[geometry])
		.filter(([, field]) => field.isExtent)
		.map(([key]) => key);

/**
 * Validates the coordinate fields `features.geometry` requires.
 *
 * @param o - The object doc being checked, read as a plain record
 * @param path - JSON path of `o` itself; each diagnostic appends its field name to it
 * @param geometry - The type's `features.geometry`, which picks the field set
 * @param autoHeight - Whether a `rect` geometry may leave `height` out (see `supportsAutoHeight`);
 *   ignored by every other geometry
 * @returns One diagnostic per field that is missing or out of range, in declaration order
 */
export const validateGeometryFields = (
	o: Record<string, unknown>,
	path: string,
	geometry: GeometryType,
	autoHeight: boolean,
): SemanticDiagnostic[] =>
	Object.entries(geometryFields[geometry]).flatMap(([key, field]) =>
		field.validate(o, path, key, autoHeight),
	);
