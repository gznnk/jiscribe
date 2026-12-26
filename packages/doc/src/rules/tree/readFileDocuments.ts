import { readChildren } from "./readChildren";
import { readEmbeddedDoc } from "./readEmbeddedDoc";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/** One document of a file: its own, or the one an embedded canvas holds. */
export type FileDocument = {
	/**
	 * Id of the canvas object holding the document, the nearest one when canvases hold
	 * one another; null for the file's own.
	 */
	holderId: string | null;
	/** The document itself, not a copy, so editing it edits the file. */
	doc: CanvasDoc;
};

/**
 * Every document of a file: the file's own, then the embedded document of each
 * object whose type holds one (readEmbeddedDoc), in the order a depth-first walk
 * meets those objects, groups and the embedded documents themselves included: a
 * canvas's document is followed by all those nested in it, before the next canvas's.
 *
 * @param doc - The file's own document
 * @param definitions - The type table the file is read against, which says which
 *   types hold children and which an embedded document
 * @returns The file's own document first, with a null `holderId`; never empty
 */
export const readFileDocuments = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): FileDocument[] => {
	const documents: FileDocument[] = [];
	const visitObjects = (objects: readonly ObjectDoc[]): void => {
		objects.forEach((object) => {
			const embeddedDoc = readEmbeddedDoc(object, definitions);
			if (embeddedDoc !== null) {
				visitDocument({ holderId: object.id, doc: embeddedDoc });
			}
			visitObjects(readChildren(object, definitions));
		});
	};
	const visitDocument = (document: FileDocument): void => {
		documents.push(document);
		visitObjects(document.doc.root);
	};
	visitDocument({ holderId: null, doc });
	return documents;
};
