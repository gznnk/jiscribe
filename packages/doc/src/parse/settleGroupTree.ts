import { isString } from "@jiscribe/basic-validators";

import type { DocumentPlace } from "./utils/documentPlace";
import {
	FILE_DOCUMENT_PLACE,
	joinDocumentPath,
	readEmbeddedDocumentToWalk,
} from "./utils/documentPlace";
import type { ObjectTreeNode } from "./utils/mapObjectTree";
import { mapObjectTree } from "./utils/mapObjectTree";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { GroupFeatures } from "../model/objects/primitives/GroupDoc";
import type { SemanticDiagnostic } from "../model/types/SemanticDiagnostic";
import type { ObjectDocValidatorRegistry } from "../registries/ObjectDocValidatorRegistry";

export type SettleGroupTreeResult = {
	/** The input with the rule restored (the input itself when every group already kept it). */
	doc: CanvasDoc;
	/** One warning per group dropped or dissolved, innermost first. */
	warnings: SemanticDiagnostic[];
};

/**
 * Restores the rule that every group holds at least two members, on a document the
 * parser has already validated: a group holding nothing is dropped, and a group
 * holding one is replaced by that member at the same index, its own fields going with
 * it and the member left as written. Members are settled before their group, so a
 * group the settling of its members leaves with fewer than two is caught in the same
 * walk. An object of a type the registry does not know counts as a member like any
 * other. The doc ops keep the same rule on the documents they write
 * (ops/utils/settleGroupStructure.ts). The embedded document of a canvas in the
 * file's own document is settled the same way, as a document of its own.
 *
 * @param doc - A document that passed checkStructure and checkSemantics, so every object
 *   whose type holds children has an id and a `children` array; not mutated
 * @param registry - Decides which objects' children the walk descends into: every type
 *   declaring them, so a group held by another such type is settled too. The rule itself
 *   is the group's alone
 * @param place - Where the document sits in the file; omit for the file's own
 * @returns The settled document and a warning per group it dropped or dissolved. Warning
 *   paths use the input's indices.
 */
export const settleGroupTree = (
	doc: CanvasDoc,
	registry: ObjectDocValidatorRegistry,
	place: DocumentPlace = FILE_DOCUMENT_PLACE,
): SettleGroupTreeResult => {
	const warnings: SemanticDiagnostic[] = [];
	const root = mapObjectTree(doc.root, joinDocumentPath(place, "root"), {
		enter: (node, path) => {
			const embedded = readEmbeddedDocumentToWalk(node, path, place, registry);
			if (embedded === null) {
				return node;
			}
			const settledEmbedded = settleGroupTree(
				embedded.doc as CanvasDoc,
				registry,
				embedded.place,
			);
			for (const warning of settledEmbedded.warnings) {
				warnings.push(warning);
			}
			return settledEmbedded.doc === embedded.doc
				? node
				: { ...node, doc: settledEmbedded.doc };
		},
		// Every parent is walked, an empty one included, so `leave` sees an empty group.
		descend: (node) =>
			isString(node.type) &&
			registry.holdsChildren(node.type) &&
			Array.isArray(node.children),
		leave: (node, path) => {
			if (node.type !== GroupFeatures.type) {
				return node;
			}
			const children = node.children as unknown[];
			if (children.length > 1) {
				return node;
			}
			const id = node.id as string;
			if (children.length === 0) {
				warnings.push({
					path,
					message: `Group "${id}" holds no object: it is dropped, and the next save writes the document without it.`,
					severity: "warning",
					id,
				});
				return undefined;
			}
			warnings.push({
				path,
				message: `Group "${id}" holds one object: it is dissolved, the object taking its place, and the next save writes the document without the group.`,
				severity: "warning",
				id,
			});
			return children[0] as ObjectTreeNode;
		},
	});
	return root === doc.root
		? { doc, warnings }
		: { doc: { ...doc, root: root as CanvasDoc["root"] }, warnings };
};
