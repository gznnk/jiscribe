// Putting a person's unsaved edits on top of a file that was written elsewhere
// meanwhile: a three-way merge of the doc the edits were made on (base), the doc on
// screen (mine) and the doc that arrived (theirs).
//
// It goes object by object, at every depth, by id. What only one side changed is
// taken from that side; what both sides changed the same way is taken once. Where
// both changed the same object differently, or one deleted what the other changed,
// the file wins — theirs is already on disk and other readers have seen it — and
// the person's change is named in the result so that the page can say it went.
//
// Where an object sits is merged apart from what it holds: which container it is
// in, per object, and the order of each container's members, per container. So
// moving a shape and recolouring it on two sides is two edits, not a conflict. The
// document's own fields (background, view, anything unknown) are merged per key.
//
// A canvas object, the document inside it included, is one object to all of this. A
// shape the person moved into one, out of one or between two is therefore a change
// to two objects, and keeping only one of the changes would lose the shape or double
// it. Where that would happen, everything such moves join is the file's.
//
// Everything is compared as JSON, key order aside. The doc on screen comes from the
// canvas, which writes an object's keys in an order of its own, so the same object
// read from the file and written by the canvas has to count as unchanged.
//
// Nothing is validated here. A merge can still produce a doc the parser refuses —
// a connector the other side attached to an object this side deleted — so the
// caller parses the result before drawing it.

import type { CanvasDoc, ObjectDoc } from "@jiscribe/canvas";
import {
	diffCanvasDocs,
	isSameJsonValue,
	readChildren,
	readNestedDoc,
	resolveDocDefinitions,
	type CanvasDocDiff,
} from "@jiscribe/doc";

import type { CanvasMergeConflict } from "../shared/canvasMergeConflict";

/** The key a container keeps its members under (a group's `children`) */
const CHILDREN_KEY = "children";

/** The document field holding the top-level objects, merged apart from the rest */
const ROOT_KEY = "root";

/** The key a canvas object keeps its nested document under */
const NESTED_DOC_KEY = "doc";

/**
 * The built-in types alone: a plugin's type may hold neither children nor a
 * nested document (checkPluginObjectDefinition)
 */
const BUILT_IN_DEFINITIONS = resolveDocDefinitions(undefined);

/** A container's key in the maps below: an object's id, or null for the root */
type ContainerId = string | null;

/** What {@link mergeCanvasDocs} returns */
export type CanvasMergeResult = {
	/** The merged document, not yet validated */
	doc: CanvasDoc;
	/** The person's changes that were dropped, in document order; empty when none */
	conflicts: CanvasMergeConflict[];
};

type JsonRecord = Record<string, unknown>;

/** One object as a side has it, taken out of the tree */
type PlacedObject = {
	/** The object as written, its members included */
	object: JsonRecord;
	/** The container it is in; null at the top level */
	parentId: ContainerId;
	/** Whether it is a container at all (carries a members array) */
	isContainer: boolean;
};

/** A side's document taken apart into objects and container orders */
type FlatDoc = {
	objects: Map<string, PlacedObject>;
	/** Member ids of every container, in document order; the root under null */
	memberIds: Map<ContainerId, string[]>;
	/** Every id in document order, depth first */
	orderedIds: string[];
};

/** What the merge makes of one object */
type ObjectDecision = {
	/** The side's writing that is kept; undefined when the object goes */
	keptObject: PlacedObject | undefined;
	/** Why the person's change to it is dropped; undefined when none is */
	conflictReason:
		Extract<CanvasMergeConflict, { kind: "object" }>["reason"] | undefined;
};

/**
 * An object the person moved from one document of the file into another: the file's
 * own, or the one inside a canvas object. Its holder is the object the merge takes
 * it with: the canvas object it is inside, or in the file's own document, itself.
 */
type CrossDocumentMove = {
	objectId: string;
	/** Its holder in base */
	srcHolderId: string;
	/** Its holder in mine */
	destHolderId: string;
};

const isJsonRecord = (value: unknown): value is JsonRecord =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether a member of a container is an object the merge can tell apart by its id */
const isObjectWithId = (value: unknown): value is JsonRecord & { id: string } =>
	isJsonRecord(value) && typeof value.id === "string";

const readMembers = (object: JsonRecord): unknown[] | null => {
	const members = object[CHILDREN_KEY];
	return Array.isArray(members) ? members : null;
};

const flattenDoc = (doc: CanvasDoc): FlatDoc => {
	const objects = new Map<string, PlacedObject>();
	const memberIds = new Map<ContainerId, string[]>();
	const orderedIds: string[] = [];
	const visit = (members: readonly unknown[], parentId: ContainerId): void => {
		const ids: string[] = [];
		for (const member of members) {
			if (!isObjectWithId(member)) {
				continue;
			}
			const children = readMembers(member);
			ids.push(member.id);
			orderedIds.push(member.id);
			objects.set(member.id, {
				object: member,
				parentId,
				isContainer: children !== null,
			});
			if (children !== null) {
				visit(children, member.id);
			}
		}
		memberIds.set(parentId, ids);
	};
	visit(doc.root, null);
	return { objects, memberIds, orderedIds };
};

/** A {@link CanvasDocDiff} as sets, to look an id, a container or a field up in */
type DiffLookup = {
	addedIds: Set<string>;
	changedIds: Set<string>;
	movedIds: Set<string>;
	reorderedContainerIds: Set<ContainerId>;
	changedFieldKeys: Set<string>;
};

const toDiffLookup = (diff: CanvasDocDiff): DiffLookup => ({
	addedIds: new Set(diff.added.map(({ id }) => id)),
	changedIds: new Set(diff.changed.map(({ id }) => id)),
	movedIds: new Set(diff.moved.map(({ id }) => id)),
	reorderedContainerIds: new Set(
		diff.reordered.map(({ containerId }) => containerId),
	),
	changedFieldKeys: new Set(diff.fields.map(({ key }) => key)),
});

/**
 * The ids inside a canvas object, group members included; empty for any other
 * object. One inside an object of an unknown type has never been checked, so its
 * document may hold anything: what is no object with an id is passed over.
 */
const listNestedObjectIds = (object: ObjectDoc): string[] => {
	const listIds = (members: unknown): string[] =>
		Array.isArray(members)
			? members
					.filter(isObjectWithId)
					.flatMap((member) => [
						member.id,
						...listIds(readChildren(member as ObjectDoc, BUILT_IN_DEFINITIONS)),
					])
			: [];
	return listIds(readNestedDoc(object, BUILT_IN_DEFINITIONS)?.root);
};

/**
 * The moves between documents of the file in the person's edits. Only what those
 * edits added, removed or gave another nested document is read, since nothing else
 * can have lost or gained an object.
 *
 * @param mineDiff What changed from base to mine
 */
const listCrossDocumentMoves = ({
	added,
	removed,
	changed,
}: CanvasDocDiff): CrossDocumentMove[] => {
	const changedCanvases = changed.filter(({ keys }) =>
		keys.includes(NESTED_DOC_KEY),
	);
	const mapHolderIds = (
		outerObjects: readonly ObjectDoc[],
		canvases: readonly ObjectDoc[],
	): Map<string, string> => {
		const holderIds = new Map(outerObjects.map(({ id }) => [id, id]));
		for (const holder of [...outerObjects, ...canvases]) {
			for (const objectId of listNestedObjectIds(holder)) {
				holderIds.set(objectId, holder.id);
			}
		}
		return holderIds;
	};
	const srcHolderIds = mapHolderIds(
		removed.map(({ object }) => object),
		changedCanvases.map(({ before }) => before),
	);
	const destHolderIds = mapHolderIds(
		added.map(({ object }) => object),
		changedCanvases.map(({ after }) => after),
	);
	return [...destHolderIds].flatMap(([objectId, destHolderId]) => {
		const srcHolderId = srcHolderIds.get(objectId);
		return srcHolderId === undefined || srcHolderId === destHolderId
			? []
			: [{ objectId, srcHolderId, destHolderId }];
	});
};

/**
 * The moves the decisions as they stand would break: the object moved would be in
 * no kept object, or in more than one.
 *
 * @param moves The person's moves between documents of the file
 * @param decisions What becomes of every object of the three documents
 */
const findBrokenMoves = (
	moves: readonly CrossDocumentMove[],
	decisions: ReadonlyMap<string, ObjectDecision>,
): CrossDocumentMove[] => {
	if (moves.length === 0) {
		return [];
	}
	const keptCounts = new Map(moves.map(({ objectId }) => [objectId, 0]));
	const countKept = (id: string): void => {
		const keptCount = keptCounts.get(id);
		if (keptCount !== undefined) {
			keptCounts.set(id, keptCount + 1);
		}
	};
	for (const [id, { keptObject }] of decisions) {
		if (keptObject !== undefined) {
			countKept(id);
			listNestedObjectIds(keptObject.object as ObjectDoc).forEach(countKept);
		}
	}
	return moves.filter(({ objectId }) => keptCounts.get(objectId) !== 1);
};

/** The ids of the objects a connector's ends are on; empty for any other object */
const listEndOwnerIds = (object: JsonRecord | undefined): string[] =>
	object?.type === "connector"
		? [object.source, object.target].flatMap((end) =>
				isJsonRecord(end) && isObjectWithId(end.owner) ? [end.owner.id] : [],
			)
		: [];

/**
 * The objects to take from the file so that no move is left broken: both holders
 * of every broken move and every holder other moves join to those, however many
 * moves away. With them, so that taking them leaves no connector on an object that
 * is gone, every object the file's connectors among them end on, and every kept
 * connector ending on one of them that the file does not have.
 *
 * @param moves The person's moves between documents of the file
 * @param decisions What becomes of every object of the three documents
 * @param theirsObjects The objects of the file's own document
 * @returns Their ids; empty when no move is broken
 */
const findIdsToResolveToTheirs = (
	moves: readonly CrossDocumentMove[],
	decisions: ReadonlyMap<string, ObjectDecision>,
	theirsObjects: ReadonlyMap<string, PlacedObject>,
): Set<string> => {
	const brokenMoves = findBrokenMoves(moves, decisions);
	if (brokenMoves.length === 0) {
		return new Set();
	}
	const joinedIds = new Map<string, Set<string>>();
	const joinTo = (id: string, joinedId: string): void => {
		joinedIds.set(id, (joinedIds.get(id) ?? new Set()).add(joinedId));
	};
	for (const { srcHolderId, destHolderId } of moves) {
		joinTo(srcHolderId, destHolderId);
		joinTo(destHolderId, srcHolderId);
	}
	for (const [id, { keptObject }] of decisions) {
		for (const ownerId of listEndOwnerIds(keptObject?.object)) {
			if (!theirsObjects.has(ownerId)) {
				joinTo(ownerId, id);
			}
		}
	}
	const resolvedIds = new Set(brokenMoves.map((move) => move.srcHolderId));
	// A Set being iterated also visits what is added to it on the way, so this goes
	// on until nothing more is joined
	for (const id of resolvedIds) {
		joinedIds.get(id)?.forEach((joinedId) => resolvedIds.add(joinedId));
		listEndOwnerIds(theirsObjects.get(id)?.object)
			.filter((ownerId) => decisions.get(ownerId)?.keptObject === undefined)
			.forEach((ownerId) => resolvedIds.add(ownerId));
	}
	return resolvedIds;
};

/**
 * Three-way merge of one value that has no parts worth merging apart.
 *
 * @param changes.isChangedInMine Whether mine differs from base
 * @param changes.isChangedInTheirs Whether theirs differs from base
 * @param changes.isSameOnBoth Whether mine and theirs are the same
 * @returns The value to keep, and whether both sides changed it differently
 *   (theirs is then the one kept)
 */
const mergeValue = <T>(
	mineValue: T,
	theirsValue: T,
	changes: {
		isChangedInMine: boolean;
		isChangedInTheirs: boolean;
		isSameOnBoth: boolean;
	},
): { value: T; isConflict: boolean } => {
	if (!changes.isChangedInMine || changes.isSameOnBoth) {
		return { value: theirsValue, isConflict: false };
	}
	if (!changes.isChangedInTheirs) {
		return { value: mineValue, isConflict: false };
	}
	return { value: theirsValue, isConflict: true };
};

/**
 * Puts an id into an order under construction next to where a source order has it:
 * right after the nearest id before it there that is already placed. With nothing
 * placed after it there it goes last, and with nothing placed before it, right
 * before the nearest one after it — so that what a side put on top or at the
 * bottom stays there however the rest was reordered.
 *
 * @param orderedIds The order under construction; changed in place
 * @param id The id to place
 * @param sourceIds An order holding `anchorId`
 * @param anchorId The id whose place in `sourceIds` is taken: `id` itself, or the
 *   removed container `id` came out of
 */
const insertNextToSource = (
	orderedIds: string[],
	id: string,
	sourceIds: readonly string[],
	anchorId: string,
): void => {
	const anchorIndex = sourceIds.indexOf(anchorId);
	const findPlacedIndex = (sourceIndex: number, step: 1 | -1): number => {
		for (
			let index = sourceIndex + step;
			index >= 0 && index < sourceIds.length;
			index += step
		) {
			const placedIndex = orderedIds.indexOf(sourceIds[index]);
			if (placedIndex !== -1) {
				return placedIndex;
			}
		}
		return -1;
	};
	const placedAfterIndex = findPlacedIndex(anchorIndex, 1);
	if (placedAfterIndex === -1) {
		orderedIds.push(id);
		return;
	}
	const placedBeforeIndex = findPlacedIndex(anchorIndex, -1);
	orderedIds.splice(
		placedBeforeIndex === -1 ? placedAfterIndex : placedBeforeIndex + 1,
		0,
		id,
	);
};

/**
 * The container the first of the sides that has an object puts it in.
 *
 * @param id The object's id
 * @param sides The sides to look in, in order of preference
 * @returns The container's id; null for the top level, and when no side has it
 */
const findParentId = (id: string, sides: readonly FlatDoc[]): ContainerId => {
	for (const side of sides) {
		const placed = side.objects.get(id);
		if (placed !== undefined) {
			return placed.parentId;
		}
	}
	return null;
};

/**
 * Merges a person's edits (mine) and a write made elsewhere (theirs), both made on
 * the same document (base). See the top of this module for the rules.
 *
 * @param docs.base The document both sides started from: the text the host held
 *   when the person's first unsaved edit was made
 * @param docs.mine The document with the person's edits, as the canvas hands it
 *   over. Returned as theirs outright when it holds nothing base does not
 * @param docs.theirs The document that arrived, which wins every conflict. Returned
 *   as it is when mine holds no edits, so that nothing changes where there is
 *   nothing to merge
 * @returns The merged document and the person's changes it dropped. Objects are
 *   written the way the side they are taken from wrote them, unknown fields
 *   included; a container left without members is dropped, since the format has
 *   no empty group
 */
export const mergeCanvasDocs = ({
	base,
	mine,
	theirs,
}: {
	base: CanvasDoc;
	mine: CanvasDoc;
	theirs: CanvasDoc;
}): CanvasMergeResult => {
	if (isSameJsonValue(mine, base) || isSameJsonValue(mine, theirs)) {
		return { doc: theirs, conflicts: [] };
	}
	if (isSameJsonValue(theirs, base)) {
		return { doc: mine, conflicts: [] };
	}

	const flatBase = flattenDoc(base);
	const flatMine = flattenDoc(mine);
	const flatTheirs = flattenDoc(theirs);
	const mineDiff = diffCanvasDocs(base, mine);
	const mineChanges = toDiffLookup(mineDiff);
	const theirsChanges = toDiffLookup(diffCanvasDocs(base, theirs));
	// Read with theirs as the earlier side: what tells mine apart from theirs
	const sideDifferences = toDiffLookup(diffCanvasDocs(theirs, mine));
	const conflicts: CanvasMergeConflict[] = [];
	const conflictedIds = new Set<string>();
	const addObjectConflict = (
		conflict: CanvasMergeConflict & { id: string },
	) => {
		if (conflictedIds.has(conflict.id)) {
			return;
		}
		conflictedIds.add(conflict.id);
		conflicts.push(conflict);
	};

	// Document order for everything decided below: theirs first, then what only
	// mine or only base has
	const allIds = [
		...new Set([
			...flatTheirs.orderedIds,
			...flatMine.orderedIds,
			...flatBase.orderedIds,
		]),
	];

	// Which objects stay, and which side's writing of each is kept
	const decideObject = (id: string): ObjectDecision => {
		const mineObject = flatMine.objects.get(id);
		const theirsObject = flatTheirs.objects.get(id);
		if (!flatBase.objects.has(id)) {
			return {
				keptObject: theirsObject ?? mineObject,
				conflictReason: sideDifferences.changedIds.has(id)
					? "changed-on-both"
					: undefined,
			};
		}
		if (mineObject === undefined) {
			// Deleted here. It stays deleted unless the file changed it meanwhile
			return theirsChanges.changedIds.has(id) || theirsChanges.movedIds.has(id)
				? { keptObject: theirsObject, conflictReason: "deleted-here" }
				: { keptObject: undefined, conflictReason: undefined };
		}
		if (theirsObject === undefined) {
			return {
				keptObject: undefined,
				conflictReason:
					mineChanges.changedIds.has(id) || mineChanges.movedIds.has(id)
						? "deleted-there"
						: undefined,
			};
		}
		const { value, isConflict } = mergeValue(mineObject, theirsObject, {
			isChangedInMine: mineChanges.changedIds.has(id),
			isChangedInTheirs: theirsChanges.changedIds.has(id),
			isSameOnBoth: !sideDifferences.changedIds.has(id),
		});
		return {
			keptObject: value,
			conflictReason: isConflict ? "changed-on-both" : undefined,
		};
	};
	// The file's version whatever the file changed, or none where the file has none
	const resolveToTheirs = (id: string): ObjectDecision => {
		const keptObject = flatTheirs.objects.get(id);
		if (!flatMine.objects.has(id)) {
			return {
				keptObject,
				conflictReason: keptObject === undefined ? undefined : "deleted-here",
			};
		}
		if (keptObject === undefined && flatBase.objects.has(id)) {
			return { keptObject, conflictReason: "deleted-there" };
		}
		const isMineDropped =
			keptObject === undefined || sideDifferences.changedIds.has(id);
		return {
			keptObject,
			conflictReason: isMineDropped ? "changed-on-both" : undefined,
		};
	};
	const decisions = new Map(allIds.map((id) => [id, decideObject(id)]));
	for (const id of findIdsToResolveToTheirs(
		listCrossDocumentMoves(mineDiff),
		decisions,
		flatTheirs.objects,
	)) {
		decisions.set(id, resolveToTheirs(id));
	}
	const keptObjects = new Map<string, PlacedObject>();
	for (const [id, { keptObject, conflictReason }] of decisions) {
		if (conflictReason !== undefined) {
			addObjectConflict({ kind: "object", id, reason: conflictReason });
		}
		if (keptObject !== undefined) {
			keptObjects.set(id, keptObject);
		}
	}

	// The container each kept object goes into, merged apart from what it holds
	const parentIds = new Map<string, ContainerId>();
	const mergeParentId = (id: string): ContainerId => {
		const mineParentId = flatMine.objects.get(id)?.parentId;
		const theirsParentId = flatTheirs.objects.get(id)?.parentId;
		if (theirsParentId === undefined) {
			return mineParentId ?? null;
		}
		if (mineParentId === undefined) {
			return theirsParentId;
		}
		if (!flatBase.objects.has(id)) {
			return theirsParentId;
		}
		const { value, isConflict } = mergeValue(mineParentId, theirsParentId, {
			isChangedInMine: mineChanges.movedIds.has(id),
			isChangedInTheirs: theirsChanges.movedIds.has(id),
			isSameOnBoth: !sideDifferences.movedIds.has(id),
		});
		if (isConflict) {
			addObjectConflict({ kind: "placement", id });
		}
		return value;
	};
	for (const id of keptObjects.keys()) {
		parentIds.set(id, mergeParentId(id));
	}

	// A container that did not survive hands its members to the one it was in, and
	// they take its place there. `anchorIds` remembers whose place that is
	const anchorIds = new Map<string, string>();
	const findRemovedParentId = (id: string): ContainerId =>
		findParentId(id, [flatTheirs, flatMine, flatBase]);
	const settleOrphans = (): void => {
		for (const [id, initialParentId] of parentIds) {
			let parentId = initialParentId;
			let anchorId: string | null = null;
			const visitedIds = new Set<string>();
			while (parentId !== null && !visitedIds.has(parentId)) {
				const parent = keptObjects.get(parentId);
				if (parent?.isContainer === true) {
					break;
				}
				visitedIds.add(parentId);
				anchorId = parentId;
				parentId =
					parent === undefined
						? findRemovedParentId(parentId)
						: (parentIds.get(parentId) ?? null);
			}
			if (parentId !== initialParentId) {
				parentIds.set(id, visitedIds.has(parentId ?? "") ? null : parentId);
				if (anchorId !== null) {
					anchorIds.set(id, anchorId);
				}
			}
		}
	};
	settleOrphans();

	// Each side is a tree, but taking one object's container from one side and
	// another's from the other can close a loop (each moved into the other). Every
	// object on such a loop goes back to the file's container, which is a lost move
	// for those the person had moved
	const findCycleIds = (): string[] => {
		const cycleIds: string[] = [];
		for (const id of parentIds.keys()) {
			const seenIds = new Set<string>([id]);
			let parentId = parentIds.get(id) ?? null;
			while (parentId !== null && !seenIds.has(parentId)) {
				seenIds.add(parentId);
				parentId = parentIds.get(parentId) ?? null;
			}
			if (parentId === id) {
				cycleIds.push(id);
			}
		}
		return cycleIds;
	};
	for (const id of findCycleIds()) {
		const mineParentId = flatMine.objects.get(id)?.parentId;
		const fileParentId = findParentId(id, [flatTheirs, flatMine]);
		if (
			mineParentId !== undefined &&
			mineParentId !== fileParentId &&
			(mineChanges.movedIds.has(id) || mineChanges.addedIds.has(id))
		) {
			addObjectConflict({ kind: "placement", id });
		}
		parentIds.set(id, fileParentId);
		anchorIds.delete(id);
	}
	settleOrphans();

	// The order of each container's members
	const membersByContainer = new Map<ContainerId, string[]>();
	for (const [id, parentId] of parentIds) {
		const members = membersByContainer.get(parentId) ?? [];
		members.push(id);
		membersByContainer.set(parentId, members);
	}
	const mergeMemberOrder = (containerId: ContainerId): string[] => {
		const memberSet = new Set(membersByContainer.get(containerId) ?? []);
		const baseIds = flatBase.memberIds.get(containerId);
		const mineIds = flatMine.memberIds.get(containerId);
		const theirsIds = flatTheirs.memberIds.get(containerId);
		const isReorderedInMine =
			mineChanges.reorderedContainerIds.has(containerId);
		const isReorderedInTheirs =
			theirsChanges.reorderedContainerIds.has(containerId);
		if (
			isReorderedInMine &&
			isReorderedInTheirs &&
			sideDifferences.reorderedContainerIds.has(containerId)
		) {
			conflicts.push({ kind: "order", id: containerId });
		}
		const [primaryIds, secondaryIds] =
			theirsIds === undefined || (isReorderedInMine && !isReorderedInTheirs)
				? [mineIds ?? [], theirsIds ?? []]
				: [theirsIds, mineIds ?? []];
		const orderedIds = primaryIds.filter((id) => memberSet.has(id));
		// What the other side added or moved in, placed next to its neighbours there
		for (const id of secondaryIds) {
			if (memberSet.has(id) && !orderedIds.includes(id)) {
				insertNextToSource(orderedIds, id, secondaryIds, id);
			}
		}
		// Members of a container that did not survive take its place
		for (const id of memberSet) {
			if (orderedIds.includes(id)) {
				continue;
			}
			const anchorId = anchorIds.get(id) ?? id;
			const sourceIds = [theirsIds, mineIds, baseIds].find(
				(ids) => ids?.includes(anchorId) === true,
			);
			if (sourceIds === undefined) {
				orderedIds.push(id);
			} else {
				insertNextToSource(orderedIds, id, sourceIds, anchorId);
			}
		}
		return orderedIds;
	};

	// Built from the leaves up, so that a container left with no members can go
	const buildMembers = (containerId: ContainerId): ObjectDoc[] => {
		const built: ObjectDoc[] = [];
		for (const id of mergeMemberOrder(containerId)) {
			const kept = keptObjects.get(id);
			if (kept === undefined) {
				continue;
			}
			if (!kept.isContainer) {
				built.push(kept.object as ObjectDoc);
				continue;
			}
			const children = buildMembers(id);
			if (children.length > 0) {
				const container: JsonRecord = {
					...kept.object,
					[CHILDREN_KEY]: children,
				};
				built.push(container as ObjectDoc);
			}
		}
		return built;
	};
	const root = buildMembers(null);

	// The document's own fields, per key, in theirs' order with mine's new keys after
	const mergedDoc: JsonRecord = {};
	const mineFields = mine as unknown as JsonRecord;
	const theirsFields = theirs as unknown as JsonRecord;
	const fieldKeys = [
		...new Set([...Object.keys(theirsFields), ...Object.keys(mineFields)]),
	];
	for (const key of fieldKeys) {
		if (key === ROOT_KEY) {
			mergedDoc[key] = root;
			continue;
		}
		const { value, isConflict } = mergeValue(
			mineFields[key],
			theirsFields[key],
			{
				isChangedInMine: mineChanges.changedFieldKeys.has(key),
				isChangedInTheirs: theirsChanges.changedFieldKeys.has(key),
				isSameOnBoth: !sideDifferences.changedFieldKeys.has(key),
			},
		);
		if (isConflict) {
			conflicts.push({ kind: "field", key });
		}
		if (value !== undefined) {
			mergedDoc[key] = value;
		}
	}
	return { doc: mergedDoc as CanvasDoc, conflicts };
};
