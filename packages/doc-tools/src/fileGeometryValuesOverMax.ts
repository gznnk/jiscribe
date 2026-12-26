import type { CanvasDoc, GeometryValueOverMax } from "@jiscribe/doc";
import { findGeometryValuesOverMax, readFileDocuments } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

/** A value past the bound, with the document of the file holding it. */
export type FileGeometryValueOverMax = GeometryValueOverMax & {
	/**
	 * Id of the canvas object whose embedded document holds the value, `path`
	 * then being within that document; absent in the file's own document.
	 */
	canvasId?: string;
};

/**
 * findGeometryValuesOverMax over every document of the file: the file's own
 * first, then each canvas object's embedded one (readFileDocuments). Package-internal.
 *
 * @param doc - The file's own document; read as leniently as findGeometryValuesOverMax reads it
 */
export const findFileGeometryValuesOverMax = (
	doc: CanvasDoc,
): FileGeometryValueOverMax[] =>
	readFileDocuments(doc, standardObjectDocDefinitions).flatMap(
		({ holderId, doc: document }) =>
			findGeometryValuesOverMax(
				Array.isArray(document.root) ? document.root : [],
				standardObjectDocDefinitions,
			).map((value) =>
				holderId === null ? value : { ...value, canvasId: holderId },
			),
	);
