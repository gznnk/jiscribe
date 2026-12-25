import { DocOperationError } from "./errors";
import {
	collectObjectIds,
	requireObjects,
	visitObjects,
} from "./utils/objectAccess";
import { settleGroupStructure } from "./utils/settleGroupStructure";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import type { EndpointRef } from "../model/objects/types/EndpointRef";
import type { DocDefinitions } from "../plugin/DocDefinitions";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import { readPage } from "../rules/page/readPage";
import { readChildren } from "../rules/tree/readChildren";

export type DeleteObjectsResult = {
	/**
	 * Every id that left the doc with what it held: the named objects, their descendants,
	 * and the cascade. A group dissolved by the deletion is not among them, its member
	 * still being in the doc; it is in `dissolvedGroupIds`.
	 */
	deletedIds: string[];
	/** The subset dropped by the cascade rather than named: connectors and emptied groups. */
	cascadedIds: string[];
	/**
	 * Groups left with one member and dissolved, innermost first, that member standing in
	 * each one's place (README.md, "Groups").
	 */
	dissolvedGroupIds: string[];
};

const endpointOwnerId = (endpoint: unknown): string | undefined =>
	(endpoint as EndpointRef | undefined)?.owner?.id;

/** Splice out every object whose id is in `ids`, recursing into the children of the objects holding them. */
const removeByIds = (
	siblings: ObjectDoc[],
	ids: ReadonlySet<string>,
	definitions: DocDefinitions,
): void => {
	for (let index = siblings.length - 1; index >= 0; index -= 1) {
		const object = siblings[index] as ObjectRecord;
		if (ids.has(object.id)) {
			siblings.splice(index, 1);
			continue;
		}
		removeByIds(readChildren(object, definitions), ids, definitions);
	}
};

/**
 * Delete objects by id, mutating `doc` in place.
 *
 * The deletion cascades so the document stays consistent: a group takes its children with
 * it, connectors left with a missing endpoint are removed too, a group emptied by the
 * cascade goes as well, and a group left with one member is dissolved. A page left with no
 * paragraph stays, as the empty document it is. Nothing is written until every id has been
 * resolved, so a call naming one bad id leaves the document untouched.
 *
 * @param doc - Mutated in place
 * @param ids - Ids to delete; each must exist in the root tree. Naming both a group and one
 *   of its children is harmless — the child is removed once
 * @param definitions - Type table deciding which objects' children the lookup and the
 *   removal descend into
 * @returns The ids that left the doc, with the cascaded ones listed separately so a caller
 *   can report what it removed on the caller's behalf, and the groups dissolved
 * @throws {@link DocOperationError} naming every id that was not found, or when one is the
 *   page of a page document
 */
export const deleteObjects = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): DeleteObjectsResult => {
	const locations = requireObjects(doc, ids, definitions);
	const page = readPage(doc);
	if (page !== null && ids.includes(page.id)) {
		throw new DocOperationError(
			"the page cannot be deleted: it is the document itself; delete its paragraphs instead",
		);
	}
	const namedIds = new Set(
		locations.flatMap(({ object }) => collectObjectIds(object)),
	);

	const cascadedIds: string[] = [];
	visitObjects(
		doc.root,
		(object) => {
			if (!isConnectorObject(object) || namedIds.has(object.id)) {
				return;
			}
			const sourceOwnerId = endpointOwnerId(object.source);
			const targetOwnerId = endpointOwnerId(object.target);
			if (
				(sourceOwnerId !== undefined && namedIds.has(sourceOwnerId)) ||
				(targetOwnerId !== undefined && namedIds.has(targetOwnerId))
			) {
				cascadedIds.push(object.id);
			}
		},
		definitions,
	);

	removeByIds(doc.root, new Set([...namedIds, ...cascadedIds]), definitions);
	const { droppedGroupIds, dissolvedGroupIds } = settleGroupStructure(
		doc,
		definitions,
	);
	for (const droppedGroupId of droppedGroupIds) {
		cascadedIds.push(droppedGroupId);
	}

	return {
		deletedIds: [...namedIds, ...cascadedIds],
		cascadedIds,
		dissolvedGroupIds,
	};
};
