import type { ObjectTreeNode } from "./utils/mapObjectTree";
import { mapObjectTree } from "./utils/mapObjectTree";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { GroupFeatures } from "../model/objects/primitives/GroupDoc";
import type { SemanticDiagnostic } from "../model/types/SemanticDiagnostic";

export type SettleGroupTreeResult = {
	/** The input with the rule restored (the input itself when every group already kept it). */
	doc: CanvasDoc;
	/** One warning per group dropped or dissolved, innermost first. */
	warnings: SemanticDiagnostic[];
};

/** Every group is walked, an empty one included, so its `leave` sees it. */
const isGroup = (node: ObjectTreeNode): boolean =>
	node.type === GroupFeatures.type && Array.isArray(node.children);

/**
 * Restores the rule that every group holds at least two members, on a document the
 * parser has already validated: a group holding nothing is dropped, and a group
 * holding one is replaced by that member at the same index, its own fields going with
 * it and the member left as written. Members are settled before their group, so a
 * group the settling of its members leaves with fewer than two is caught in the same
 * walk. An object of a type the registry does not know counts as a member like any
 * other. The doc ops keep the same rule on the documents they write
 * (ops/utils/settleGroupStructure.ts).
 *
 * @param doc - A document that passed checkStructure and checkSemantics, so every group
 *   has an id and a `children` array; not mutated
 * @returns The settled document and a warning per group it dropped or dissolved. Warning
 *   paths use the input's indices.
 */
export const settleGroupTree = (doc: CanvasDoc): SettleGroupTreeResult => {
	const warnings: SemanticDiagnostic[] = [];
	const root = mapObjectTree(doc.root, "root", {
		enter: (node) => node,
		descend: isGroup,
		leave: (node, path) => {
			if (!isGroup(node)) {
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
