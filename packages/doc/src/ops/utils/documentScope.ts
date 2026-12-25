import { visitObjects } from "./objectAccess";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { isPageDocument } from "../../rules/page/isPageDocument";
import {
	type FileDocument,
	readFileDocuments,
} from "../../rules/tree/readFileDocuments";
import { CanvasOnlyOperationError, DocOperationError } from "../errors";

/** Where an error names a document: the file's own, or the canvas holding one. */
const describeHolder = (holderId: string | null): string =>
	holderId === null ? "on the outer canvas" : `in canvas ${holderId}`;

/** One object of the file: its type, and the canvas holding the document it is in. */
type PlacedObject = { type: string; holderId: string | null };

/** Every object of the file by its id, the first one met when an id repeats. */
const placeObjects = (
	documents: readonly FileDocument[],
	definitions: DocDefinitions,
): Map<string, PlacedObject> => {
	const placedObjectById = new Map<string, PlacedObject>();
	for (const { holderId, doc } of documents) {
		visitObjects(
			doc.root,
			({ id, type }) => {
				if (!placedObjectById.has(id)) {
					placedObjectById.set(id, { type, holderId });
				}
			},
			definitions,
		);
	}
	return placedObjectById;
};

/**
 * The nested document a canvas holds, named by the canvas's id.
 *
 * @throws {@link DocOperationError} when no object carries the id, or the one that
 *   does holds no nested document
 */
const requireCanvasDocument = (
	documents: readonly FileDocument[],
	canvasId: string,
	placedObjectById: ReadonlyMap<string, PlacedObject>,
): FileDocument => {
	const found = documents.find(({ holderId }) => holderId === canvasId);
	if (found !== undefined) {
		return found;
	}
	const placedObject = placedObjectById.get(canvasId);
	if (placedObject === undefined) {
		throw new DocOperationError(`canvas not found: ${canvasId}`);
	}
	throw new DocOperationError(
		`${canvasId} is "${placedObject.type}", not a canvas`,
	);
};

/**
 * Which document of a file an op works on: the file's own, or the one a nested
 * canvas holds (a file is a set of documents, readFileDocuments). Every op that
 * names objects runs on one document at a time, its walks never crossing into
 * another, so the objects it names have to sit in one.
 *
 * Without `canvasId` the ids decide: the document holding them, or the file's
 * own when none of them is found anywhere (the op then reports them missing as
 * ever). With it the named canvas's document is the one, and an id found in
 * another document is refused. The id of a canvas object itself sits in the
 * document the frame is in, not in the one it holds.
 *
 * @param fileDoc - The file's own document
 * @param ids - Every id the op names, its arguments' object references included
 *   (a connector end's owner); one no document holds is passed over
 * @param canvasId - A canvas the caller names as the op's document; undefined
 *   lets `ids` decide
 * @param definitions - The type table the file is read against
 * @returns The document, not a copy, with the canvas holding it (null for the
 *   file's own)
 * @throws {@link DocOperationError} when the ids sit in more than one document,
 *   when one sits outside the canvas `canvasId` names, or when `canvasId` names
 *   no object or one that is not a canvas
 */
export const resolveOpDocument = (
	fileDoc: CanvasDoc,
	ids: Iterable<string>,
	canvasId: string | undefined,
	definitions: DocDefinitions,
): FileDocument => {
	const documents = readFileDocuments(fileDoc, definitions);
	if (documents.length === 1 && canvasId === undefined) {
		return documents[0];
	}
	const placedObjectById = placeObjects(documents, definitions);
	const idsByHolderId = new Map<string | null, string[]>();
	for (const id of new Set(ids)) {
		const placedObject = placedObjectById.get(id);
		if (placedObject === undefined) {
			continue;
		}
		const heldIds = idsByHolderId.get(placedObject.holderId) ?? [];
		heldIds.push(id);
		idsByHolderId.set(placedObject.holderId, heldIds);
	}

	if (canvasId !== undefined) {
		const target = requireCanvasDocument(documents, canvasId, placedObjectById);
		const outsideIds = [...idsByHolderId]
			.filter(([holderId]) => holderId !== canvasId)
			.map(
				([holderId, heldIds]) =>
					`${heldIds.join(", ")} ${describeHolder(holderId)}`,
			);
		if (outsideIds.length > 0) {
			throw new DocOperationError(
				`not in canvas ${canvasId}: ${outsideIds.join("; ")}`,
			);
		}
		return target;
	}

	if (idsByHolderId.size > 1) {
		const placedIds = [...idsByHolderId].map(
			([holderId, heldIds]) =>
				`${heldIds.join(", ")} ${describeHolder(holderId)}`,
		);
		throw new DocOperationError(
			`${[...idsByHolderId.values()].flat().join(", ")} sit in different canvases: name objects of one canvas at a time (${placedIds.join("; ")})`,
		);
	}
	const [holderId] = [...idsByHolderId.keys()];
	return (
		documents.find((document) => document.holderId === (holderId ?? null)) ??
		documents[0]
	);
};

/**
 * The document an op working by the coordinates of objects works on: the one
 * {@link resolveOpDocument} finds, refused when it is a page document, which has
 * none.
 *
 * @param operationName - The op, as `DocOps` spells it, for the refusal to name
 * @param fileDoc - The file's own document, the only one of a file a page may be in
 * @param ids - Every id the op names, as {@link resolveOpDocument} takes them
 * @param canvasId - A canvas the caller names as the op's document; undefined
 *   lets `ids` decide
 * @param definitions - The type table the file is read against
 * @returns The document, not a copy, with the canvas holding it
 * @throws {@link CanvasOnlyOperationError} for a page document, and
 *   {@link DocOperationError} for what {@link resolveOpDocument} refuses, which comes
 *   first
 */
export const resolveCanvasOpDocument = (
	operationName: string,
	fileDoc: CanvasDoc,
	ids: Iterable<string>,
	canvasId: string | undefined,
	definitions: DocDefinitions,
): FileDocument => {
	const opDocument = resolveOpDocument(fileDoc, ids, canvasId, definitions);
	if (isPageDocument(opDocument.doc)) {
		throw new CanvasOnlyOperationError(operationName);
	}
	return opDocument;
};
