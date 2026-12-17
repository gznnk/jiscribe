import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import {
	isSameJsonFieldsExcept,
	isSameJsonValue,
} from "../json/isSameJsonValue";

/** A container in a {@link CanvasDocDiff}: an object's id, or null for the top level (`doc.root`) */
export type CanvasDocDiffContainerId = string | null;

/**
 * What changed from one document to another, object by object by id at every
 * depth. Every list is empty when nothing did.
 *
 * Where an object is, is told by its own entry only. A container in `added` /
 * `removed`, or in `changed`, keeps its `children`, and each of its members has
 * an entry of its own besides (a group deleted with its members puts the group
 * and every member in `removed`). To undo a diff, put a container back with an
 * empty `children` and then each member from its own entry, in ascending
 * `index` of the earlier document.
 *
 * An `index` counts the container's members that are objects with a string
 * `id`, skipping any other: it is the position in the container's id list as
 * `reordered` gives it. An id listed twice in one container is at its last
 * position. On a document holding an id twice, or a member that is not an
 * object with a string `id`, undoing by these positions is not guaranteed to
 * give the earlier document back.
 *
 * One id can be both in `changed` and in `moved`: what an object holds and where
 * it sits are told apart.
 */
export type CanvasDocDiff = {
	/**
	 * Objects only the later document holds, in its document order (depth
	 * first). `object` is the document's own, not a copy; `index` is the
	 * position in the `parentId` container of the later document
	 */
	added: {
		id: string;
		object: ObjectDoc;
		parentId: CanvasDocDiffContainerId;
		index: number;
	}[];
	/**
	 * Objects only the earlier document holds, in its document order. `object`
	 * is the document's own, not a copy; `index` is the position in the
	 * `parentId` container of the earlier document
	 */
	removed: {
		id: string;
		object: ObjectDoc;
		parentId: CanvasDocDiffContainerId;
		index: number;
	}[];
	/**
	 * Objects both documents hold whose own fields differ, in the later
	 * document's order. Which container an object is in is not part of it
	 * (that is `moved`), and neither are its members: `children` is left out of
	 * the comparison whatever it holds, except that an object that is a
	 * container (carries a `children` array) on one side only is changed, with
	 * `"children"` among `keys`. `keys` are the top-level keys whose values
	 * differ, in `after`'s key order followed by the keys only `before` has; a
	 * key holding `undefined` counts as absent. `before` / `after` are the
	 * documents' own objects, not copies, `children` included
	 */
	changed: {
		id: string;
		keys: string[];
		before: ObjectDoc;
		after: ObjectDoc;
	}[];
	/**
	 * Objects both documents hold in different containers, in the later
	 * document's order, with the position in each container
	 */
	moved: {
		id: string;
		beforeParentId: CanvasDocDiffContainerId;
		beforeIndex: number;
		afterParentId: CanvasDocDiffContainerId;
		afterIndex: number;
	}[];
	/**
	 * Containers both documents hold (the top level included) whose members held
	 * on both sides come in a different order; members added, removed or moved
	 * in or out alone do not make one. The top level first, then the later
	 * document's order. `beforeIds` / `afterIds` are all of the container's
	 * member ids on each side, those not held on both included, and an id listed
	 * twice stays twice
	 */
	reordered: {
		containerId: CanvasDocDiffContainerId;
		beforeIds: string[];
		afterIds: string[];
	}[];
	/**
	 * Document fields other than `root` whose values differ, in the later
	 * document's key order followed by the keys only the earlier one has. A key
	 * holding `undefined` counts as absent, and the side without the key has
	 * `undefined`. The values are the documents' own, not copies
	 */
	fields: { key: string; before: unknown; after: unknown }[];
};

type JsonRecord = Record<string, unknown>;

/** The key a container keeps its members under */
const CHILDREN_KEY = "children";

/** The document field holding the top-level objects */
const ROOT_KEY = "root";

/** One object of a document as the diff reads it */
type DiffEntry = {
	object: ObjectDoc;
	parentId: CanvasDocDiffContainerId;
	index: number;
	/** Whether it carries a `children` array */
	isContainer: boolean;
};

/** A document taken apart into objects and container member lists */
type DiffSide = {
	/** Each id's last occurrence */
	entries: Map<string, DiffEntry>;
	/** Each container's member ids, from the last visit of that container id; the top level under null */
	memberIds: Map<CanvasDocDiffContainerId, string[]>;
	/** Every id once, at its last occurrence, depth first */
	orderedIds: string[];
};

const isJsonRecord = (value: unknown): value is JsonRecord =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const readSide = (doc: CanvasDoc): DiffSide => {
	const entries = new Map<string, DiffEntry>();
	const memberIds = new Map<CanvasDocDiffContainerId, string[]>();
	const visitedIds: string[] = [];
	const visit = (
		members: readonly unknown[],
		parentId: CanvasDocDiffContainerId,
	): void => {
		const ids: string[] = [];
		for (const member of members) {
			if (!isJsonRecord(member) || typeof member.id !== "string") {
				continue;
			}
			const children = member[CHILDREN_KEY];
			const isContainer = Array.isArray(children);
			entries.set(member.id, {
				object: member as ObjectDoc,
				parentId,
				index: ids.length,
				isContainer,
			});
			ids.push(member.id);
			visitedIds.push(member.id);
			if (isContainer) {
				visit(children, member.id);
			}
		}
		memberIds.set(parentId, ids);
	};
	visit(Array.isArray(doc.root) ? doc.root : [], null);
	const orderedIds: string[] = [];
	const seenIds = new Set<string>();
	for (let index = visitedIds.length - 1; index >= 0; index -= 1) {
		const id = visitedIds[index];
		if (!seenIds.has(id)) {
			seenIds.add(id);
			orderedIds.push(id);
		}
	}
	orderedIds.reverse();
	return { entries, memberIds, orderedIds };
};

/** The keys holding something other than `undefined` */
const listDefinedKeys = (record: JsonRecord): string[] =>
	Object.keys(record).filter((key) => record[key] !== undefined);

/**
 * The top-level keys whose values differ, `after`'s first, then those only
 * `before` has.
 *
 * @param isDifferent - Whether the values under a key differ
 */
const listDifferentKeys = (
	before: JsonRecord,
	after: JsonRecord,
	isDifferent: (key: string) => boolean,
): string[] => {
	const afterKeys = listDefinedKeys(after);
	const afterKeySet = new Set(afterKeys);
	return [
		...afterKeys,
		...listDefinedKeys(before).filter((key) => !afterKeySet.has(key)),
	].filter(isDifferent);
};

/** Whether the ids two lists hold in common come in the same order on both */
const isSameRelativeOrder = (
	leftIds: readonly string[],
	rightIds: readonly string[],
): boolean => {
	const leftSet = new Set(leftIds);
	const rightSet = new Set(rightIds);
	const leftCommon = leftIds.filter((id) => rightSet.has(id));
	const rightCommon = rightIds.filter((id) => leftSet.has(id));
	return leftCommon.every((id, index) => rightCommon[index] === id);
};

/**
 * What changed from one document to another, by object id at every depth.
 *
 * Nothing is validated, so a document the parser would refuse is read all the
 * same: a member that is not an object with a string `id` is skipped, a `root`
 * that is not an array reads as empty, and an id held twice is read at its last
 * occurrence. A container is any object carrying a `children` array, whatever
 * its type — unlike `readChildren`, which asks the type's declaration — so
 * no type table is needed. Values are compared as JSON, key order aside
 * ({@link isSameJsonValue}).
 *
 * One change goes unreported: on an object that is a container on neither side,
 * a `children` value that is not an array. A parsed document never holds one.
 *
 * @param beforeDoc - The earlier document, the one the diff is read from
 * @param afterDoc - The later document; the lists follow its order where both
 *   hold an object. Neither document is changed or copied: the objects and
 *   values in the result are theirs
 * @returns The changes; every list empty when the documents hold the same
 */
export const diffCanvasDocs = (
	beforeDoc: CanvasDoc,
	afterDoc: CanvasDoc,
): CanvasDocDiff => {
	const before = readSide(beforeDoc);
	const after = readSide(afterDoc);
	const added: CanvasDocDiff["added"] = [];
	const changed: CanvasDocDiff["changed"] = [];
	const moved: CanvasDocDiff["moved"] = [];
	for (const id of after.orderedIds) {
		const afterEntry = after.entries.get(id);
		if (afterEntry === undefined) {
			continue;
		}
		const beforeEntry = before.entries.get(id);
		if (beforeEntry === undefined) {
			added.push({
				id,
				object: afterEntry.object,
				parentId: afterEntry.parentId,
				index: afterEntry.index,
			});
			continue;
		}
		const isContainerChanged =
			beforeEntry.isContainer !== afterEntry.isContainer;
		if (
			isContainerChanged ||
			!isSameJsonFieldsExcept(
				beforeEntry.object,
				afterEntry.object,
				CHILDREN_KEY,
			)
		) {
			const beforeObject = beforeEntry.object as JsonRecord;
			const afterObject = afterEntry.object as JsonRecord;
			changed.push({
				id,
				keys: listDifferentKeys(beforeObject, afterObject, (key) =>
					key === CHILDREN_KEY
						? isContainerChanged
						: !isSameJsonValue(beforeObject[key], afterObject[key]),
				),
				before: beforeEntry.object,
				after: afterEntry.object,
			});
		}
		if (beforeEntry.parentId !== afterEntry.parentId) {
			moved.push({
				id,
				beforeParentId: beforeEntry.parentId,
				beforeIndex: beforeEntry.index,
				afterParentId: afterEntry.parentId,
				afterIndex: afterEntry.index,
			});
		}
	}

	const removed: CanvasDocDiff["removed"] = [];
	for (const id of before.orderedIds) {
		const beforeEntry = before.entries.get(id);
		if (beforeEntry !== undefined && !after.entries.has(id)) {
			removed.push({
				id,
				object: beforeEntry.object,
				parentId: beforeEntry.parentId,
				index: beforeEntry.index,
			});
		}
	}

	const reordered: CanvasDocDiff["reordered"] = [];
	for (const containerId of [null, ...after.orderedIds]) {
		const beforeIds = before.memberIds.get(containerId);
		const afterIds = after.memberIds.get(containerId);
		if (
			beforeIds !== undefined &&
			afterIds !== undefined &&
			!isSameRelativeOrder(afterIds, beforeIds)
		) {
			reordered.push({ containerId, beforeIds, afterIds });
		}
	}

	const beforeFields = beforeDoc as JsonRecord;
	const afterFields = afterDoc as JsonRecord;
	const fields = listDifferentKeys(
		beforeFields,
		afterFields,
		(key) =>
			key !== ROOT_KEY && !isSameJsonValue(beforeFields[key], afterFields[key]),
	).map((key) => ({
		key,
		before: beforeFields[key],
		after: afterFields[key],
	}));

	return { added, removed, changed, moved, reordered, fields };
};
