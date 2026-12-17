import type { PolyVertex } from "@jiscribe/geometry";

import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { GeometryType } from "../../model/objects/types/GeometryType";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/** The geometry a type declares (`features.geometry`); undefined for a type the table does not know. */
export const geometryOf = (
	object: ObjectRecord,
	definitions: DocDefinitions,
): GeometryType | undefined => definitions.get(object.type)?.features.geometry;

/** A numeric doc field read leniently: anything but a finite number counts as 0. */
export const readNumber = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) ? value : 0;

/**
 * A `points` doc field read leniently: anything but an array counts as no points;
 * the elements are not checked, a vertex's handles included (PolyVertex).
 */
export const readPoints = (value: unknown): PolyVertex[] =>
	Array.isArray(value) ? (value as PolyVertex[]) : [];
