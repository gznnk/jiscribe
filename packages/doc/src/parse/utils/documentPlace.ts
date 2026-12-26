import { isObject, isString } from "@jiscribe/basic-validators";

import type { ObjectTreeNode } from "./mapObjectTree";
import type { ObjectDocValidatorRegistry } from "../../registries/ObjectDocValidatorRegistry";

/**
 * Where a document a parse stage walks sits in the file: the file's own, or the
 * one an embedded canvas holds under `doc` (ObjectFeatures.embeddedDoc). Every stage
 * past checkNestingDepth, which counts straight through embedded documents, works on
 * one document at a time and descends into an embedded one only from the file's own, so
 * a chain of embedded documents costs one level whatever its depth.
 */
export type DocumentPlace = {
	/**
	 * Diagnostic path of the document itself, which `root`, `view` and the other
	 * frame fields are appended to: `""` for the file's own, `root[3].doc` for an
	 * embedded one.
	 */
	path: string;
	/** Whether the document is an embedded one, inside which no embedded document is walked. */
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
 * node sits in the file's own document and its type holds one. Null for a node
 * inside an embedded document — that one is never walked, and checkStructure
 * refuses it — for a type holding none, an opaque one included, and for a `doc`
 * that is not an object, which checkStructure reports.
 *
 * @param node - An object node of the document `place` names
 * @param path - Diagnostic path of `node` itself (`root[3]`)
 * @param place - The document `node` sits in
 * @param registry - Decides which types hold an embedded document
 * @returns The embedded document as the file wrote it and where it sits, or null
 */
export const readEmbeddedDocumentToWalk = (
	node: ObjectTreeNode,
	path: string,
	place: DocumentPlace,
	registry: ObjectDocValidatorRegistry,
): { doc: ObjectTreeNode; place: DocumentPlace } | null => {
	if (
		place.isEmbedded ||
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
