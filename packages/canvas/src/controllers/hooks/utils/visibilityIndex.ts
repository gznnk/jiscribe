import type { BoundingBox, Point } from "@jiscribe/geometry";

import { isConnectorShiftedWithOwners } from "../../../rendering/layers/content/MovePreview";
import type { MovePreview } from "../../../rendering/layers/content/MovePreview";
import {
	listConnectorDrawnLinePoints,
	resolveConnectorPointsCached,
	resolveEndpointOwner,
} from "../../../rendering/objects/connector/geometry/endpoints";
import type { ObjectState } from "../../../states/objects/base/ObjectState";
import {
	isConnectorState,
	type ConnectorState,
} from "../../../states/objects/connector/ConnectorState";
import { isGroupState } from "../../../states/objects/primitives/group/GroupState";
import { collectCowChangedKeys } from "../../utils/cowObjects";
import {
	calcConnectorDrawnBoundingBox,
	calcConnectorExtentBound,
} from "../../utils/extent/calcConnectorBoundingBox";
import { calcObjectBoundingBox } from "../../utils/extent/calcObjectBoundingBox";
import type { VisualExtentRegistries } from "../../utils/extent/VisualExtentRegistries";

/**
 * Cached inputs and result of one object's bbox computation. An entry is
 * reusable only while the object itself is unchanged, and for a connector also
 * the path it was boxed from: a connector's geometry follows its owners, so the
 * box stands while its owners are the same objects, or failing that while
 * resolveConnectorPointsCached hands back the same path — which it does through
 * a style-only edit of an owner, and not once one moves. A connector's owners
 * are its drag-start ones while a move drag draws it shifted (MovePreview), and
 * its box is then the start path's, shifted by the drag's delta when compared.
 *
 * Replaced, never mutated, so an entry's identity tells whether it was reused.
 */
type VisibilityCacheEntry = {
	/** The object's own state as of the last update, never a drag-start one: compareIndexedStates finds a change by it. */
	obj: ObjectState;
	/** The path a connector was boxed from; null for any other object, and for a connector whose `bbox` is a bound. */
	resolved: ReturnType<typeof resolveConnectorPointsCached>;
	/** A connector's endpoint owners when it was boxed; null for any other object. */
	sourceOwner: ObjectState | null;
	/** See `sourceOwner`. */
	targetOwner: ObjectState | null;
	bbox: BoundingBox | null;
	/**
	 * Whether `bbox` is only a connector's conservative bound
	 * (calcConnectorExtentBound), taken because it lay off screen: enough to
	 * keep the connector culled, never to show it, which takes routing it.
	 */
	isBound: boolean;
};

/** One non-group object, updated in place as the index follows the document. */
type VisibilityLeaf = {
	id: string;
	/** The groups above it, outermost first; one array shared by a group's direct leaves. */
	groupIds: readonly string[];
	isConnector: boolean;
	/** Whether the move drag draws it shifted (isConnectorShiftedWithOwners); its `entry` is then the drag-start path's. */
	isShifted: boolean;
	entry: VisibilityCacheEntry;
};

/**
 * What viewport culling knows of the document, kept for a canvas's lifetime and
 * brought up to date in place (updateVisibilityIndex). Diffed against the inputs
 * it last took itself rather than against the previous render's, so a render
 * React repeats or discards leaves it consistent.
 */
export type VisibilityIndex = {
	/** Every non-group object reachable from `rootIds`, in drawing order. */
	leaves: VisibilityLeaf[];
	leafById: Map<string, VisibilityLeaf>;
	/** Every reachable group's `childIds` as indexed. */
	childIdsByGroupId: Map<string, readonly string[]>;
	/**
	 * Connectors by the id of either endpoint's owner, whether or not that owner
	 * exists. Null from a rebuild until an update needs it, so rebuilds in a row
	 * never build it.
	 */
	connectorIdsByOwnerId: Map<string, Set<string>> | null;
	/** The owners in `connectorIdsByOwnerId` that are neither a leaf nor an indexed group. */
	unindexedOwnerIds: Set<string>;
	/** Ids `rootIds` or a `childIds` named that had no state. */
	missingIds: Set<string>;
	/** The inputs of the last update; null before the first. */
	objects: Record<string, ObjectState> | null;
	/** See `objects`. */
	rootIds: string[] | null;
	/** See `objects`. */
	registries: VisualExtentRegistries | null;
	/** The move drag of the last update; undefined when there was none. */
	movePreview: MovePreview | undefined;
};

/** The inputs one update judges the document by. */
type VisibilityPass = {
	objects: Record<string, ObjectState>;
	registries: VisualExtentRegistries;
	/** World rect an object has to reach to count as on screen. */
	visibleRect: BoundingBox;
	movePreview: MovePreview | undefined;
};

const NO_IDS: ReadonlySet<string> = new Set();
const NO_GROUP_IDS: readonly string[] = [];

/** Returns an index holding nothing; the first update fills it. */
export const createVisibilityIndex = (): VisibilityIndex => ({
	leaves: [],
	leafById: new Map(),
	childIdsByGroupId: new Map(),
	connectorIdsByOwnerId: null,
	unindexedOwnerIds: new Set(),
	missingIds: new Set(),
	objects: null,
	rootIds: null,
	registries: null,
	movePreview: undefined,
});

/** The cache entry the index holds for an object, undefined when `id` is not an indexed leaf. Read by tests only. */
export const readVisibilityEntry = (
	index: VisibilityIndex,
	id: string,
): VisibilityCacheEntry | undefined => index.leafById.get(id)?.entry;

/** Whether a box, moved by `shift`, reaches the visible rect. */
const isBoxOnScreen = (
	bbox: BoundingBox,
	shift: Point | null,
	visibleRect: BoundingBox,
): boolean => {
	const shiftX = shift?.x ?? 0;
	const shiftY = shift?.y ?? 0;
	return (
		bbox.left + shiftX <= visibleRect.right &&
		bbox.right + shiftX >= visibleRect.left &&
		bbox.top + shiftY <= visibleRect.bottom &&
		bbox.bottom + shiftY >= visibleRect.top
	);
};

/** Whether an entry counts as on screen; one without a box always does. */
export const isEntryOnScreen = (
	{ bbox }: VisibilityCacheEntry,
	shift: Point | null,
	visibleRect: BoundingBox,
): boolean => !bbox || isBoxOnScreen(bbox, shift, visibleRect);

/**
 * A connector's entry in this pass: a bound when that is enough to tell it is
 * off screen, otherwise the box of its routed path. Either is taken before the
 * drag's delta. `prevEntry` is handed back as is while it still holds.
 */
export const resolveConnectorEntry = (
	connector: ConnectorState,
	isShifted: boolean,
	prevEntry: VisibilityCacheEntry | undefined,
	{ objects, registries, visibleRect, movePreview }: VisibilityPass,
): VisibilityCacheEntry => {
	// Drawn from its owners' start states, shifted with them (see ObjectsRenderer).
	const shiftingPreview = isShifted ? movePreview : undefined;
	const ownerObjects = shiftingPreview?.startObjects ?? objects;
	const shift = shiftingPreview?.delta ?? null;
	const sourceOwner = resolveEndpointOwner(ownerObjects, connector.source);
	const targetOwner = resolveEndpointOwner(ownerObjects, connector.target);
	// Identity first: a rebuild after an edit leaves most connectors and their
	// owners as they were, and comparing owner geometry for each of them would
	// cost more than the reuse saves.
	const isSameInputs =
		prevEntry !== undefined &&
		prevEntry.obj === connector &&
		prevEntry.sourceOwner === sourceOwner &&
		prevEntry.targetOwner === targetOwner;
	if (
		isSameInputs &&
		(!prevEntry.isBound ||
			!prevEntry.bbox ||
			!isBoxOnScreen(prevEntry.bbox, shift, visibleRect))
	) {
		return prevEntry;
	}
	if (!isSameInputs) {
		const bound = calcConnectorExtentBound(
			connector,
			sourceOwner,
			targetOwner,
			registries,
		);
		if (bound && !isBoxOnScreen(bound, shift, visibleRect)) {
			return {
				obj: connector,
				resolved: null,
				sourceOwner,
				targetOwner,
				bbox: bound,
				isBound: true,
			};
		}
	}
	const resolved = resolveConnectorPointsCached(
		connector,
		sourceOwner,
		targetOwner,
		registries.objectOutline,
		registries.objectAnchorRegion,
		registries.objectExtraConnectPoints,
		registries.objectGeometryKey,
	);
	if (
		prevEntry &&
		!prevEntry.isBound &&
		prevEntry.obj === connector &&
		prevEntry.resolved === resolved
	) {
		return { ...prevEntry, sourceOwner, targetOwner };
	}
	return {
		obj: connector,
		resolved,
		sourceOwner,
		targetOwner,
		bbox: resolved
			? calcConnectorDrawnBoundingBox(
					connector,
					listConnectorDrawnLinePoints(resolved),
					registries.objectShapeStyleDefaults,
				)
			: null,
		isBound: false,
	};
};

/** The entry of a leaf that is not a connector; `prevEntry` as is while its object is unchanged. */
const resolveObjectEntry = (
	obj: ObjectState,
	prevEntry: VisibilityCacheEntry | undefined,
	{ objects, registries }: VisibilityPass,
): VisibilityCacheEntry =>
	prevEntry && prevEntry.obj === obj
		? prevEntry
		: {
				obj,
				resolved: null,
				sourceOwner: null,
				targetOwner: null,
				bbox: calcObjectBoundingBox(obj, objects, registries),
				isBound: false,
			};

const isShiftedConnector = (
	connector: ConnectorState,
	{ movePreview, objects }: VisibilityPass,
): boolean =>
	movePreview !== undefined &&
	isConnectorShiftedWithOwners(connector, movePreview, objects);

const attachConnectorToOwners = (
	{ leafById, childIdsByGroupId, unindexedOwnerIds }: VisibilityIndex,
	connectorIdsByOwnerId: Map<string, Set<string>>,
	connector: ConnectorState,
): void => {
	for (const endpoint of [connector.source, connector.target]) {
		const ownerId = endpoint.owner?.id;
		if (!ownerId) {
			continue;
		}
		const connectorIds = connectorIdsByOwnerId.get(ownerId);
		if (connectorIds) {
			connectorIds.add(connector.id);
		} else {
			connectorIdsByOwnerId.set(ownerId, new Set([connector.id]));
			if (!leafById.has(ownerId) && !childIdsByGroupId.has(ownerId)) {
				unindexedOwnerIds.add(ownerId);
			}
		}
	}
};

/** The index's owner lists, built from the connectors as its entries hold them when there are none. */
const ensureConnectorIdsByOwnerId = (
	index: VisibilityIndex,
): Map<string, Set<string>> => {
	if (index.connectorIdsByOwnerId === null) {
		index.connectorIdsByOwnerId = new Map();
		for (const { entry } of index.leaves) {
			if (isConnectorState(entry.obj)) {
				attachConnectorToOwners(index, index.connectorIdsByOwnerId, entry.obj);
			}
		}
	}
	return index.connectorIdsByOwnerId;
};

/** Moves a connector between the owner lists when its new state names other owners. */
const reattachConnector = (
	index: VisibilityIndex,
	connectorIdsByOwnerId: Map<string, Set<string>>,
	prevConnector: ObjectState,
	connector: ConnectorState,
): void => {
	if (
		!isConnectorState(prevConnector) ||
		(prevConnector.source.owner?.id === connector.source.owner?.id &&
			prevConnector.target.owner?.id === connector.target.owner?.id)
	) {
		return;
	}
	for (const endpoint of [prevConnector.source, prevConnector.target]) {
		if (endpoint.owner) {
			connectorIdsByOwnerId.get(endpoint.owner.id)?.delete(connector.id);
		}
	}
	attachConnectorToOwners(index, connectorIdsByOwnerId, connector);
};

/** Walks the whole document anew, reusing the entries the index holds unless the registries changed. */
const rebuildVisibilityIndex = (
	index: VisibilityIndex,
	rootIds: string[],
	pass: VisibilityPass,
): void => {
	const { objects, registries } = pass;
	// The entries do not record the registries they were boxed with.
	const prevLeafById =
		index.registries === registries
			? index.leafById
			: new Map<string, VisibilityLeaf>();
	const leaves: VisibilityLeaf[] = [];
	const leafById = new Map<string, VisibilityLeaf>();
	const childIdsByGroupId = new Map<string, readonly string[]>();
	const missingIds = new Set<string>();

	const visit = (id: string, groupIds: readonly string[]): void => {
		const obj = objects[id];
		if (!obj) {
			missingIds.add(id);
			return;
		}

		if (isGroupState(obj)) {
			childIdsByGroupId.set(id, obj.childIds);
			const childGroupIds = [...groupIds, id];
			for (const childId of obj.childIds) {
				visit(childId, childGroupIds);
			}
			return;
		}

		const visitedLeaf = leafById.get(id);
		if (visitedLeaf) {
			// Named by more than one list: on screen, it shows every group it is in.
			visitedLeaf.groupIds = [...visitedLeaf.groupIds, ...groupIds];
			return;
		}

		const prevLeaf = prevLeafById.get(id);
		const isConnector = isConnectorState(obj);
		const isShifted = isConnector && isShiftedConnector(obj, pass);
		const entry = isConnector
			? resolveConnectorEntry(obj, isShifted, prevLeaf?.entry, pass)
			: resolveObjectEntry(obj, prevLeaf?.entry, pass);
		const leaf = { id, groupIds, isConnector, isShifted, entry };
		leaves.push(leaf);
		leafById.set(id, leaf);
	};
	for (const rootId of rootIds) {
		visit(rootId, NO_GROUP_IDS);
	}

	index.leaves = leaves;
	index.leafById = leafById;
	index.childIdsByGroupId = childIdsByGroupId;
	index.connectorIdsByOwnerId = null;
	index.unindexedOwnerIds = new Set();
	index.missingIds = missingIds;
};

const isSameIds = (a: readonly string[], b: readonly string[]): boolean =>
	a === b || (a.length === b.length && a.every((id, i) => id === b[i]));

/**
 * Whether a changed id alters which leaves there are, or their kind. An id
 * neither indexed nor missed cannot: only a list naming it would reach it.
 */
const hasStructureChanged = (
	index: VisibilityIndex,
	objects: Record<string, ObjectState>,
	changedIds: ReadonlySet<string>,
): boolean => {
	for (const id of changedIds) {
		const obj: ObjectState | undefined = objects[id];
		const childIds = index.childIdsByGroupId.get(id);
		if (childIds) {
			if (!isGroupState(obj) || !isSameIds(obj.childIds, childIds)) {
				return true;
			}
			continue;
		}
		const leaf = index.leafById.get(id);
		if (leaf) {
			if (
				!obj ||
				isGroupState(obj) ||
				isConnectorState(obj) !== leaf.isConnector
			) {
				return true;
			}
			continue;
		}
		if (obj && index.missingIds.has(id)) {
			return true;
		}
	}
	return false;
};

/**
 * Re-judges the leaves `changedIds` names and the connectors hanging off them,
 * or off a shape the move drag moves now or moved in the last update. Any other
 * connector has the inputs it had, so its entry stands.
 */
const updateChangedLeaves = (
	index: VisibilityIndex,
	changedIds: ReadonlySet<string>,
	pass: VisibilityPass,
): void => {
	const { objects, movePreview } = pass;
	if (changedIds.size === 0 && movePreview === index.movePreview) {
		return;
	}
	const { leafById } = index;
	const connectorIdsByOwnerId = ensureConnectorIdsByOwnerId(index);
	const connectorIds = new Set<string>();

	// Reattaches every connector first, so the owner lists read below are current.
	for (const id of changedIds) {
		const leaf = leafById.get(id);
		if (!leaf) {
			continue;
		}
		const obj = objects[id];
		if (isConnectorState(obj)) {
			reattachConnector(index, connectorIdsByOwnerId, leaf.entry.obj, obj);
			connectorIds.add(id);
		} else {
			leaf.entry = resolveObjectEntry(obj, leaf.entry, pass);
		}
	}

	const addAttachedConnectors = (ownerIds: ReadonlySet<string>): void => {
		for (const ownerId of ownerIds) {
			for (const id of connectorIdsByOwnerId.get(ownerId) ?? NO_IDS) {
				connectorIds.add(id);
			}
		}
	};
	addAttachedConnectors(changedIds);
	if (movePreview !== index.movePreview) {
		addAttachedConnectors(movePreview?.translatedIds ?? NO_IDS);
		addAttachedConnectors(index.movePreview?.translatedIds ?? NO_IDS);
	}

	for (const id of connectorIds) {
		const leaf = leafById.get(id);
		const connector = objects[id];
		if (!leaf || !isConnectorState(connector)) {
			continue;
		}
		leaf.isShifted = isShiftedConnector(connector, pass);
		leaf.entry = resolveConnectorEntry(
			connector,
			leaf.isShifted,
			leaf.entry,
			pass,
		);
	}
};

/**
 * The ids an update has to look at, found by comparing every state the index
 * depends on: the groups', whatever has turned up under a missing id, those of
 * owners outside the tree, and the leaves'. The groups and the missing ids come
 * first: where they show the tree changed, the document is walked anew, which
 * needs neither the owner lists nor a comparison of the leaves.
 *
 * @returns The ids, or null when the groups or the missing ids changed the tree
 */
const compareIndexedStates = (
	index: VisibilityIndex,
	objects: Record<string, ObjectState>,
	prevObjects: Record<string, ObjectState>,
): ReadonlySet<string> | null => {
	const changedIds = new Set<string>();
	const addChanged = (ids: Iterable<string>): void => {
		for (const id of ids) {
			if (objects[id] !== prevObjects[id]) {
				changedIds.add(id);
			}
		}
	};
	addChanged(index.childIdsByGroupId.keys());
	addChanged(index.missingIds);
	if (hasStructureChanged(index, objects, changedIds)) {
		return null;
	}
	// Fills `unindexedOwnerIds`.
	ensureConnectorIdsByOwnerId(index);
	addChanged(index.unindexedOwnerIds);
	for (const { id, entry } of index.leaves) {
		if (objects[id] !== entry.obj) {
			changedIds.add(id);
		}
	}
	return changedIds;
};

/**
 * The ids whose state may differ from the last update's, taken from the
 * copy-on-write overlays where they tell; null when comparing shows the tree
 * changed (compareIndexedStates).
 */
const collectChangedIds = (
	index: VisibilityIndex,
	objects: Record<string, ObjectState>,
	prevObjects: Record<string, ObjectState>,
): ReadonlySet<string> | null =>
	objects === prevObjects
		? NO_IDS
		: (collectCowChangedKeys(objects, prevObjects) ??
			compareIndexedStates(index, objects, prevObjects));

/**
 * Brings the index up to date with the pass: only the objects that changed
 * while the tree and the registries are the ones it holds, otherwise by walking
 * the whole document. A connector bounded in an earlier pass keeps its bound even where
 * this one's visible rect reaches it (see calcVisibleObjectIds).
 */
export const updateVisibilityIndex = (
	index: VisibilityIndex,
	rootIds: string[],
	pass: VisibilityPass,
): void => {
	const { objects, registries, movePreview } = pass;
	const changedIds =
		index.objects !== null &&
		rootIds === index.rootIds &&
		registries === index.registries
			? collectChangedIds(index, objects, index.objects)
			: null;
	if (changedIds === null || hasStructureChanged(index, objects, changedIds)) {
		rebuildVisibilityIndex(index, rootIds, pass);
	} else {
		updateChangedLeaves(index, changedIds, pass);
	}
	index.objects = objects;
	index.rootIds = rootIds;
	index.registries = registries;
	index.movePreview = movePreview;
};
