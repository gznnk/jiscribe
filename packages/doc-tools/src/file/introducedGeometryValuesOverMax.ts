import type { CanvasDoc } from "@jiscribe/doc";
import { GEOMETRY_MAGNITUDE_MAX } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

import {
	findFileGeometryValuesOverMax,
	type FileGeometryValueOverMax,
} from "../fileGeometryValuesOverMax";

/** The key an object is matched by across an edit: its id and type, never its place in the tree. */
const toObjectKey = (objectId: string, objectType: string): string =>
	`${objectType}\u0000${objectId}`;

/**
 * The values past the bound in a canvas file's text, which has parsed before,
 * in every document of it.
 */
const findInText = (text: string): FileGeometryValueOverMax[] =>
	findFileGeometryValuesOverMax(JSON.parse(text) as CanvasDoc);

/**
 * The values past `GEOMETRY_MAGNITUDE_MAX` in `nextText` held by an object that
 * held none in `baselineText`: what a write-back refuses. Judged by object, not
 * by value: an object already holding one may hold any while it is put back, and
 * its values may even go further out. Objects are matched by id and type, so a
 * reorder or a regrouping does not make one new; a new object given the id and
 * type of one deleted in the same edit is taken for it.
 *
 * @param baselineText The file's text as the edit read it; undefined for a file
 *   being created, every object of which is then new
 * @param nextText The text about to be written, as serializeCanvasFile wrote it
 * @returns The values in document order, the file's own document first and
 *   then each canvas object's embedded one; empty when the edit brought no object
 *   past the bound
 */
export const findIntroducedGeometryValuesOverMax = (
	baselineText: string | undefined,
	nextText: string,
): FileGeometryValueOverMax[] => {
	const nextValues = findInText(nextText);
	if (nextValues.length === 0 || baselineText === undefined) {
		return nextValues;
	}
	const baselineKeys = new Set(
		findInText(baselineText).map((value) =>
			toObjectKey(value.objectId, value.objectType),
		),
	);
	return nextValues.filter(
		(value) => !baselineKeys.has(toObjectKey(value.objectId, value.objectType)),
	);
};

/**
 * The refusal of a write over {@link findIntroducedGeometryValuesOverMax}'s
 * values, one line per value.
 *
 * @param values Non-empty
 */
export const formatGeometryValuesOverMax = (
	values: readonly FileGeometryValueOverMax[],
): string => {
	const lines = values.map(
		(value) =>
			`- ${value.objectId} (${value.objectType}${value.canvasId === undefined ? "" : `, inside canvas ${value.canvasId}`}) ${value.path}: ${String(value.value)}`,
	);
	// A connector's corners are routed around the shapes it joins, so a shape that
	// far off takes them with it.
	const routeNote = values.some(
		(value) =>
			value.kind === "vertex" &&
			standardObjectDocDefinitions.get(value.objectType)?.features.geometry ===
				"route",
	)
		? "\nA connector's corners follow the shapes it joins: put a shape that far off back first."
		: "";
	return `refused to write (the edit would take these past ${GEOMETRY_MAGNITUDE_MAX} px either way, the most a stored coordinate or size may be):\n${lines.join("\n")}${routeNote}`;
};
