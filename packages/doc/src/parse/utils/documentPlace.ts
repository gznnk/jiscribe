import { isObject, isString } from "@jiscribe/basic-validators";

import type { ObjectTreeNode } from "./mapObjectTree";
import type { ObjectDocValidatorRegistry } from "../../registries/ObjectDocValidatorRegistry";

/**
 * Where a document a parse stage walks sits in the file: the file's own, or the
 * one an embedded canvas holds under `doc` (ObjectFeatures.embeddedDoc). Every stage
 * past checkNestingDepth, which counts straight through embedded documents and so
 * bounds how many hold one another, works on one document at a time and descends from
 * it into the ones its canvases hold.
 */
export type DocumentPlace = {
	/**
	 * Diagnostic path of the document itself, which `root`, `view` and the other
	 * frame fields are appended to: `""` for the file's own, `root[3].doc` for an
	 * embedded one, `root[3].doc.root[0].doc` for one inside that.
	 */
	path: string;
	/** Whether the document is an embedded one, which only the wording of a diagnostic turns on. */
	isEmbedded: boolean;
};

/** The file's own document: its fields are named from the top (`root[0]`, `view.open`). */
export const FILE_DOCUMENT_PLACE: DocumentPlace = {
	path: "",
	isEmbedded: false,
};

/**
 * The diagnostic path of one field of a document.
 *
 * @param place - The document the field belongs to
 * @param field - The field's own name (`root`, `view`, `version`)
 */
export const joinDocumentPath = (
	place: DocumentPlace,
	field: string,
): string => (place.path === "" ? field : `${place.path}.${field}`);

/**
 * The embedded document a stage descends into from `node`: its `doc`, when the
 * node's type holds one. Null for a type holding none, an opaque one included, and
 * for a `doc` that is not an object, which checkStructure reports.
 *
 * @param node - An object node of any document of the file
 * @param path - Diagnostic path of `node` itself (`root[3]`)
 * @param registry - Decides which types hold an embedded document
 * @returns The embedded document as the file wrote it and where it sits, or null
 */
export const readEmbeddedDocumentToWalk = (
	node: ObjectTreeNode,
	path: string,
	registry: ObjectDocValidatorRegistry,
): { doc: ObjectTreeNode; place: DocumentPlace } | null => {
	if (
		!isString(node.type) ||
		!registry.holdsEmbeddedDoc(node.type) ||
		!isObject(node.doc)
	) {
		return null;
	}
	return {
		doc: node.doc as ObjectTreeNode,
		place: { path: `${path}.doc`, isEmbedded: true },
	};
};
