import { readChildren } from "./readChildren";
import { readEmbeddedDoc } from "./readEmbeddedDoc";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/** Rewrites the owner of one connector end, when the owner is among the reissued ids. */
const remapEndpointOwner = (
	endpoint: unknown,
	idRemap: ReadonlyMap<string, string>,
): void => {
	if (typeof endpoint !== "object" || endpoint === null) {
		return;
	}
	const owner = (endpoint as { owner?: unknown }).owner;
	if (typeof owner !== "object" || owner === null) {
		return;
	}
	const ownerId = (owner as { id?: unknown }).id;
	if (typeof ownerId !== "string") {
		return;
	}
	const reissuedId = idRemap.get(ownerId);
	if (reissuedId !== undefined) {
		(owner as { id: string }).id = reissuedId;
	}
};

/** {@link reissueEmbeddedDocIds} on a document that is the caller's own, written in place. */
const reissueIdsInPlace = (
	doc: CanvasDoc,
	allocateId: (prefix: string) => string,
	definitions: DocDefinitions,
): void => {
	const idRemap = new Map<string, string>();
	const reissue = (objects: readonly ObjectDoc[]): void => {
		objects.forEach((object) => {
			const reissuedId = allocateId(object.type);
			idRemap.set(object.id, reissuedId);
			object.id = reissuedId;
			const embeddedDoc = readEmbeddedDoc(object, definitions);
			if (embeddedDoc !== null) {
				reissueIdsInPlace(embeddedDoc, allocateId, definitions);
			}
			reissue(readChildren(object, definitions));
		});
	};
	reissue(doc.root);
	doc.root.forEach((object) => {
		if (object.type !== "connector") {
			return;
		}
		const connector = object as ObjectRecord;
		remapEndpointOwner(connector.source, idRemap);
		remapEndpointOwner(connector.target, idRemap);
	});
};

/**
 * A copy of an embedded canvas's document with every object id replaced by a fresh
 * one, groups' children and the documents of the canvases in it included, and each
 * connector end owned by an object of its own document moved to the new id — what a
 * copied canvas needs for its objects not to repeat the original's. An end owned by
 * an id that is not among them is left as it is.
 * An object of a type `definitions` does not know gets a new id of its own, but
 * what it holds is copied untouched, ids inside it included (OpaqueObjectDoc).
 *
 * @param doc - The embedded document; not mutated
 * @param allocateId - Hands out each new id, called once per object in document
 *   order with the object's `type` as the prefix; every id it returns must be
 *   unused in the file the copy is to join
 * @param definitions - The type table the document is read against, which says
 *   which types hold children or a document of their own to descend into
 * @returns The copy; its `root` and every object in it are new objects
 */
export const reissueEmbeddedDocIds = (
	doc: CanvasDoc,
	allocateId: (prefix: string) => string,
	definitions: DocDefinitions,
): CanvasDoc => {
	const copiedDoc = structuredClone(doc);
	reissueIdsInPlace(copiedDoc, allocateId, definitions);
	return copiedDoc;
};
