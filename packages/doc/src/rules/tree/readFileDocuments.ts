import { readChildren } from "./readChildren";
import { readNestedDoc } from "./readNestedDoc";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { DocDefinitions } from "../../plugin/DocDefinitions";

/** One document of a file: its own, or the one a nested canvas holds. */
export type FileDocument = {
	/** Id of the canvas object holding the document; null for the file's own. */
	holderId: string | null;
	/** The document itself, not a copy, so editing it edits the file. */
	doc: CanvasDoc;
};

/**
 * Every document of a file: the file's own, then the nested document of each
 * object whose type holds one (readNestedDoc), in the order a depth-first walk of
 * the file's own tree meets those objects, groups included. Only the file's own
 * document is walked: a nested document holds no canvas of its own (the parser
 * refuses one), so the result is one level deep.
 *
 * @param doc - The file's own document
 * @param definitions - The type table the file is read against, which says which
 *   types hold children and which a nested document
 * @returns The file's own document first, with a null `holderId`; never empty
 */
export const readFileDocuments = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): FileDocument[] => {
	const documents: FileDocument[] = [{ holderId: null, doc }];
	const visit = (objects: readonly ObjectDoc[]): void => {
		objects.forEach((object) => {
			const nestedDoc = readNestedDoc(object, definitions);
			if (nestedDoc !== null) {
				documents.push({ holderId: object.id, doc: nestedDoc });
			}
			visit(readChildren(object, definitions));
		});
	};
	visit(doc.root);
	return documents;
};
