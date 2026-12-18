import { isObject } from "@jiscribe/basic-validators";

import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import {
	GEOMETRY_MAGNITUDE_MAX,
	isPointsGeometry,
} from "../../model/objects/types/GeometryType";
import type { ObjectFeatures } from "../../model/objects/types/ObjectFeatures";
import { VERTEX_HANDLE_KEYS } from "../../model/objects/types/Poly";
import { collectGeometryKeys } from "../fieldGroups/validateGeometryFields";

/**
 * What is read off a type: its `features`, and the field names it declares
 * beyond them. A `DocDefinitions` map is one.
 */
type GeometryDeclarations = ReadonlyMap<
	string,
	{ features: ObjectFeatures; extraKeys?: readonly string[] }
>;

/**
 * Which kind of stored value a {@link GeometryValueOverMax} is, which decides
 * the edit that puts it back.
 * - `"field"`: a field on the object itself — a geometry's position or extent,
 *   or the width a block text wraps in
 * - `"vertex"`: a vertex of `points`, or one of its handles
 * - `"freeEnd"`: a connector end that rests on no shape (`anchor.point`)
 * - `"labelOffset"`: a connector label's distance off its line
 */
export type GeometryValueOverMaxKind =
	"field" | "vertex" | "freeEnd" | "labelOffset";

/** One stored coordinate or extent past {@link GEOMETRY_MAGNITUDE_MAX} either way. */
export type GeometryValueOverMax = {
	/** Id of the object holding the value. */
	objectId: string;
	/** Type of the object holding the value. */
	objectType: string;
	/** Which kind of value it is. */
	kind: GeometryValueOverMaxKind;
	/** Where the value sits within its object (`width`, `points[2].handleIn.x`, `source.anchor.point.y`, `label.offset`). */
	field: string;
	/** Where the value sits in the document, as the parser spells it (`root[3].children[0].width`). */
	path: string;
	/** The value as stored. */
	value: number;
};

const isOverMax = (value: unknown): value is number =>
	typeof value === "number" && Math.abs(value) > GEOMETRY_MAGNITUDE_MAX;

/** The x and y of a point-like record, each when over the bound. */
const findPointValues = (
	point: unknown,
	field: string,
): { field: string; value: number }[] => {
	if (!isObject(point)) {
		return [];
	}
	return (["x", "y"] as const).flatMap((axis) => {
		const value = point[axis];
		return isOverMax(value) ? [{ field: `${field}.${axis}`, value }] : [];
	});
};

/** The values of one object over the bound, its children left out. */
const findObjectValues = (
	object: Record<string, unknown>,
	definitions: GeometryDeclarations,
): { kind: GeometryValueOverMaxKind; field: string; value: number }[] => {
	const definition = definitions.get(String(object.type));
	if (definition === undefined) {
		return [];
	}
	const { geometry, text } = definition.features;
	const found: {
		kind: GeometryValueOverMaxKind;
		field: string;
		value: number;
	}[] = [];
	for (const key of collectGeometryKeys(geometry)) {
		if (isPointsGeometry(geometry) && key === "points") {
			const points = Array.isArray(object.points) ? object.points : [];
			points.forEach((vertex: unknown, index) => {
				const vertexField = `points[${index}]`;
				const handleValues = isObject(vertex)
					? VERTEX_HANDLE_KEYS.flatMap((handleKey) =>
							findPointValues(vertex[handleKey], `${vertexField}.${handleKey}`),
						)
					: [];
				for (const entry of [
					...findPointValues(vertex, vertexField),
					...handleValues,
				]) {
					found.push({ kind: "vertex", ...entry });
				}
			});
			continue;
		}
		const value = object[key];
		if (isOverMax(value)) {
			found.push({ kind: "field", field: key, value });
		}
	}
	// A block text keeps a width beside its point geometry (isBlockLayoutText).
	if (
		!collectGeometryKeys(geometry).includes("width") &&
		(definition.extraKeys ?? []).includes("width") &&
		isOverMax(object.width)
	) {
		found.push({ kind: "field", field: "width", value: object.width });
	}
	if (geometry === "route") {
		for (const end of ["source", "target"] as const) {
			const endpoint = object[end];
			const anchor = isObject(endpoint) ? endpoint.anchor : undefined;
			if (isObject(anchor) && anchor.kind === "free") {
				for (const entry of findPointValues(
					anchor.point,
					`${end}.anchor.point`,
				)) {
					found.push({ kind: "freeEnd", ...entry });
				}
			}
		}
	}
	if (text === "pathLabel" && isObject(object.label)) {
		const offset = object.label.offset;
		if (isOverMax(offset)) {
			found.push({ kind: "labelOffset", field: "label.offset", value: offset });
		}
	}
	return found;
};

const collectValues = (
	objects: readonly unknown[],
	pathPrefix: string,
	definitions: GeometryDeclarations,
	found: GeometryValueOverMax[],
): void => {
	objects.forEach((object, index) => {
		if (!isObject(object)) {
			return;
		}
		const objectPath = `${pathPrefix}[${index}]`;
		for (const entry of findObjectValues(object, definitions)) {
			found.push({
				objectId: String(object.id),
				objectType: String(object.type),
				...entry,
				path: `${objectPath}.${entry.field}`,
			});
		}
		if (Array.isArray(object.children)) {
			collectValues(
				object.children,
				`${objectPath}.children`,
				definitions,
				found,
			);
		}
	});
};

/**
 * Every stored coordinate and extent of a document past
 * {@link GEOMETRY_MAGNITUDE_MAX} either way: the fields its type's geometry
 * declares (a position, a width, a radius, each vertex of `points` and each of
 * its handles), and the ones stored beside them (a connector's free end and its
 * label's offset, a block text's width).
 *
 * @param root - The document's `root`, read leniently: a value that is not a
 *   number, or an object that is not a record, is passed over, so the parsed
 *   JSON of a file can be handed over as it is. Group children are read too
 * @param definitions - The type table `features` and `extraKeys` are read from,
 *   such as a `DocDefinitions`; an object of a type it lacks is passed over,
 *   along with anything it holds
 * @returns The values in document order, an object's own before its children's;
 *   a value of exactly the bound is not one. Empty when there are none
 */
export const findGeometryValuesOverMax = (
	root: readonly ObjectDoc[],
	definitions: GeometryDeclarations,
): GeometryValueOverMax[] => {
	const found: GeometryValueOverMax[] = [];
	collectValues(root, "root", definitions, found);
	return found;
};
