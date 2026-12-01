import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { GroupFeatures } from "../../model/objects/primitives/GroupDoc";
import { readChildren } from "../../rules/tree/readChildren";

export type SettledGroupStructure = {
	/** Groups left without a member and removed, innermost first. */
	droppedGroupIds: string[];
	/** Groups left with one member and dissolved, innermost first. */
	dissolvedGroupIds: string[];
};

/**
 * Restore the rule that every group holds at least two members, across the whole tree.
 * A group holding nothing is removed; a group holding one is replaced by that member at
 * the same index, its own fields (`meta`, `rotation`, flips, `lockAspectRatio`) going with
 * it and the member left as written. Members are settled before their group, so a group
 * the settling of its members leaves with fewer than two is caught in the same walk.
 *
 * An object of a type the definitions do not know counts as a member like any other.
 *
 * @param doc - Mutated in place; not touched at all when every group already holds two or
 *   more
 * @returns What was removed and what was dissolved, both empty when nothing changed
 */
export const settleGroupStructure = (doc: CanvasDoc): SettledGroupStructure => {
	const droppedGroupIds: string[] = [];
	const dissolvedGroupIds: string[] = [];
	const visit = (siblings: ObjectDoc[]): void => {
		// Back to front so a splice leaves the indexes still to visit untouched.
		for (let index = siblings.length - 1; index >= 0; index -= 1) {
			const object = siblings[index];
			if (object.type !== GroupFeatures.type) {
				continue;
			}
			const children = readChildren(object);
			visit(children);
			if (children.length === 0) {
				droppedGroupIds.push(object.id);
				siblings.splice(index, 1);
			} else if (children.length === 1) {
				dissolvedGroupIds.push(object.id);
				siblings.splice(index, 1, children[0]);
			}
		}
	};
	visit(doc.root);
	return { droppedGroupIds, dissolvedGroupIds };
};
