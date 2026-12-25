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
// In a page document the objects are the paragraphs, and one of them can hold what
// the person took from the ones after it: joining a paragraph onto the one before it
// leaves its text there alone. So where the file wins over such a paragraph, the ones
// the person removed right after it stay as well.
//
// A canvas object's frame and the document it holds are merged apart as well, the
// document by these same rules, so two edits inside one canvas object are a conflict
// only where they are of the same object there.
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
	GroupFeatures,
	isSameJsonFieldsExcept,
	isSameJsonValue,
	ParagraphFeatures,
	readNestedDoc,
	type CanvasDocDiff,
} from "@jiscribe/doc";

import { BUILT_IN_DEFINITIONS } from "./builtInDefinitions";
import type { CanvasMergeConflict } from "../shared/canvasMergeConflict";

/** The key a container keeps its members under (a group's `children`) */
const CHILDREN_KEY = "children";

/** The document field holding the top-level objects, merged apart from the rest */
const ROOT_KEY = "root";

/** The key a canvas object holds its document under */
const NESTED_DOC_KEY = "doc";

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

const isJsonRecord = (value: unknown): value is JsonRecord =>
	typeof value === "object" && value !== null && !Array.isArray(value);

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
			if (!isJsonRecord(member) || typeof member.id !== "string") {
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

/** A conflict found in the document a canvas object holds, as one of the file's */
const toFileConflict = (
	conflict: CanvasMergeConflict,
	canvasId: string,
): CanvasMergeConflict => {
	if (conflict.kind === "field") {
		return { ...conflict, canvasId };
	}
	return conflict.kind === "order" && conflict.id === null
		? { ...conflict, id: canvasId }
		: conflict;
};

/**
 * Merges a canvas object both sides changed: its frame as one value, and the
 * document it holds object by object.
 *
 * @param id The canvas object's id, which the conflicts of its document are named by
 * @param sides The object as each side has it
 * @returns The merged object and the conflicts in it; null when it is not a canvas
 *   object on every side, which leaves no documents to merge
 */
const mergeCanvasObject = (
	id: string,
	{ base, mine, theirs }: Record<"base" | "mine" | "theirs", JsonRecord>,
): { object: JsonRecord; conflicts: CanvasMergeConflict[] } | null => {
	const [baseDoc, mineDoc, theirsDoc] = [base, mine, theirs].map((object) =>
		readNestedDoc(object as ObjectDoc, BUILT_IN_DEFINITIONS),
	);
	if (!baseDoc || !mineDoc || !theirsDoc) {
		return null;
	}
	const { value: frame, isConflict } = mergeValue(mine, theirs, {
		isChangedInMine: !isSameJsonFieldsExcept(base, mine, NESTED_DOC_KEY),
		isChangedInTheirs: !isSameJsonFieldsExcept(base, theirs, NESTED_DOC_KEY),
		isSameOnBoth: isSameJsonFieldsExcept(mine, theirs, NESTED_DOC_KEY),
	});
	const nested = mergeCanvasDocs({
		base: baseDoc,
		mine: mineDoc,
		theirs: theirsDoc,
	});
	const frameConflicts: CanvasMergeConflict[] = isConflict
		? [{ kind: "object", id, reason: "changed-on-both" }]
		: [];
	return {
		object: { ...frame, [NESTED_DOC_KEY]: nested.doc },
		conflicts: [
			...frameConflicts,
			...nested.conflicts.map((conflict) => toFileConflict(conflict, id)),
		],
	};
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
 * The blocks of a page whose removal goes with a change to a paragraph before them.
 * An edit across paragraphs (joining two, typing over a selection) leaves what is
 * kept of their text in the first and removes the rest, so where the file wins over
 * the first, the text of the rest would be in neither document.
 *
 * @param changedId An object the person changed
 * @param flatBase The document the edit was made on, whose order says what follows it
 * @param baseMemberIndexes Where each object of the base stands among the members of
 *   its container
 * @param flatMine The person's document
 * @returns Ids of the blocks the person removed after it, up to the first paragraph
 *   they kept; empty for anything but a paragraph. A block of an unknown type they
 *   kept is passed over, and one they removed is listed only between removed
 *   paragraphs: with none after it, no edit across paragraphs took it
 */
const findIdsRemovedWith = (
	changedId: string,
	flatBase: FlatDoc,
	baseMemberIndexes: ReadonlyMap<string, number>,
	flatMine: FlatDoc,
): string[] => {
	const changedBlock = flatBase.objects.get(changedId);
	const changedIndex = baseMemberIndexes.get(changedId);
	if (
		changedBlock?.object.type !== ParagraphFeatures.type ||
		changedIndex === undefined
	) {
		return [];
	}
	const blockIds = flatBase.memberIds.get(changedBlock.parentId) ?? [];
	const removedIds: string[] = [];
	let countUpToLastParagraph = 0;
	for (let index = changedIndex + 1; index < blockIds.length; index += 1) {
		const id = blockIds[index];
		const isParagraph =
			flatBase.objects.get(id)?.object.type === ParagraphFeatures.type;
		if (!flatMine.objects.has(id)) {
			removedIds.push(id);
			if (isParagraph) {
				countUpToLastParagraph = removedIds.length;
			}
		} else if (isParagraph) {
			break;
		}
	}
	return removedIds.slice(0, countUpToLastParagraph);
};

/**
 * Merges a person's edits (mine) and a write made elsewhere (theirs), both made on
 * the same document (base). See the top of this module for the rules.
 *
 * @param docs.base The document both sides started from: what the host held when the
 *   person's first unsaved edit was made, or a write of the page's own that landed
 *   with its answer lost
 * @param docs.mine The document with the person's edits, as the canvas hands it
 *   over. Returned as theirs outright when it holds nothing base does not
 * @param docs.theirs The document that arrived, which wins every conflict. Returned
 *   as it is when mine holds no edits, so that nothing changes where there is
 *   nothing to merge
 * @returns The merged document and the person's changes it dropped. Objects are
 *   written the way the side they are taken from wrote them, unknown fields
 *   included; a group left without members is dropped, since the format has no
 *   empty one, and a page is kept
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
	const mineChanges = toDiffLookup(diffCanvasDocs(base, mine));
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

	// Whether the merge below reports a change of the person's to this object as lost:
	// its "deleted-there" and "changed-on-both" cases, which this has to agree with
	const isMineLost = (id: string): boolean =>
		mineChanges.changedIds.has(id) &&
		(!flatTheirs.objects.has(id) ||
			(theirsChanges.changedIds.has(id) && sideDifferences.changedIds.has(id)));
	const baseMemberIndexes = new Map(
		[...flatBase.memberIds.values()].flatMap((memberIds) =>
			memberIds.map((id, index) => [id, index] as const),
		),
	);
	// What the person removed right after a paragraph where the file wins over them
	const removedWithLostIds = new Set(
		flatBase.orderedIds
			.filter(isMineLost)
			.flatMap((id) =>
				findIdsRemovedWith(id, flatBase, baseMemberIndexes, flatMine),
			),
	);

	// Which objects stay, and which side's writing of each is kept. Where a change of
	// the person's to an object of the base is lost here, isMineLost has to say so too
	const keptObjects = new Map<string, PlacedObject>();
	for (const id of allIds) {
		const baseObject = flatBase.objects.get(id);
		const mineObject = flatMine.objects.get(id);
		const theirsObject = flatTheirs.objects.get(id);
		if (baseObject === undefined) {
			if (mineObject !== undefined && theirsObject !== undefined) {
				if (sideDifferences.changedIds.has(id)) {
					addObjectConflict({ kind: "object", id, reason: "changed-on-both" });
				}
				keptObjects.set(id, theirsObject);
			} else if (mineObject !== undefined) {
				keptObjects.set(id, mineObject);
			} else if (theirsObject !== undefined) {
				keptObjects.set(id, theirsObject);
			}
			continue;
		}
		if (mineObject === undefined && theirsObject === undefined) {
			continue;
		}
		if (mineObject === undefined && theirsObject !== undefined) {
			// Deleted here. It stays deleted unless the file changed it meanwhile, or
			// won over the paragraph its text may have gone to
			if (
				theirsChanges.changedIds.has(id) ||
				theirsChanges.movedIds.has(id) ||
				removedWithLostIds.has(id)
			) {
				addObjectConflict({ kind: "object", id, reason: "deleted-here" });
				keptObjects.set(id, theirsObject);
			}
			continue;
		}
		if (mineObject !== undefined && theirsObject === undefined) {
			if (mineChanges.changedIds.has(id) || mineChanges.movedIds.has(id)) {
				addObjectConflict({ kind: "object", id, reason: "deleted-there" });
			}
			continue;
		}
		if (mineObject === undefined || theirsObject === undefined) {
			continue;
		}
		const { value, isConflict } = mergeValue(mineObject, theirsObject, {
			isChangedInMine: mineChanges.changedIds.has(id),
			isChangedInTheirs: theirsChanges.changedIds.has(id),
			isSameOnBoth: !sideDifferences.changedIds.has(id),
		});
		const mergedCanvas = isConflict
			? mergeCanvasObject(id, {
					base: baseObject.object,
					mine: mineObject.object,
					theirs: theirsObject.object,
				})
			: null;
		if (mergedCanvas !== null) {
			for (const conflict of mergedCanvas.conflicts) {
				if (conflict.kind === "object" || conflict.kind === "placement") {
					addObjectConflict(conflict);
				} else {
					conflicts.push(conflict);
				}
			}
			keptObjects.set(id, { ...value, object: mergedCanvas.object });
			continue;
		}
		if (isConflict) {
			addObjectConflict({ kind: "object", id, reason: "changed-on-both" });
		}
		keptObjects.set(id, value);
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

	// Built from the leaves up, so that a group left with no members can go. Every
	// other container stays: a page is the document itself, and an unknown type's
	// rules are not known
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
			if (children.length > 0 || kept.object.type !== GroupFeatures.type) {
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
