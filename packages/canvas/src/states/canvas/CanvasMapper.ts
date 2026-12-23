import type {
	CanvasDoc,
	ObjectDoc,
	OpaqueObjectDoc,
	ObjectType,
} from "@jiscribe/doc";
import { holdsChildren } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";

import type { CanvasState } from "./CanvasState";
import type { OpaqueObjectPlacement } from "./OpaqueObjectPlacement";
import { collectOpaqueDocs } from "./utils/collectOpaqueDocs";
import {
	isSameJsonFieldsExcept,
	isSameJsonValue,
} from "./utils/isSameJsonValue";
import { readChildDocs } from "./utils/readChildDocs";
import { restoreOpaqueObjects } from "./utils/restoreOpaqueObjects";
import { MetaMapper } from "../objects/base/MetaMapper";
import type { ObjectState } from "../objects/base/ObjectState";
import { isParentState, type ParentState } from "../objects/base/ParentState";
import type { GroupState } from "../objects/primitives/group/GroupState";
import type { ObjectContentResizerRegistry } from "../registry/ObjectContentResizerRegistry";
import type { ObjectMapperRegistry } from "../registry/ObjectMapperRegistry";
import { calculateGroupOrientedBounds } from "../utils/calculateGroupOrientedBounds";

/**
 * Converts CanvasDoc (tree structure) to CanvasState (flat structure).
 * This process normalizes the object tree into a flat map for O(1) access.
 *
 * **Caller's responsibility**: `doc` must be a valid doc that has passed
 * `createCanvasParser` (two-stage validation). This function assumes—without
 * re-checking—that IDs are unique, references are consistent, and the tree is
 * acyclic (the policy of not carrying defensive cost internally →
 * docs/01-design-philosophy.md principle 4). Validation is guaranteed at the
 * external-input boundary (host / the `SYNC_EXTERNAL` entry point). The parser has to
 * know the same plugin set this canvas maps: a type the parser was not given is passed
 * through opaque and unchecked, and if `mapper` carries it anyway, its mapper meets
 * fields no validator has seen.
 *
 * The registries are passed one by one (not as the full bundle) so the states
 * layer stays decoupled from the controller-layer registries; both of these are
 * states-layer registries (docs/02-architecture.md).
 *
 * An object whose type `mapper` does not carry is not mapped: it is held aside
 * in `opaqueObjects` with where it sat, along with the outermost parent holding
 * it, whole, and the connectors with an end on what is held
 * ({@link collectOpaqueDocs}), and {@link canvasToDoc} writes it back unchanged.
 * So nothing that reads `objects` meets it — it is not drawn and cannot be
 * selected, nor is any object sharing a group with it — and no save loses it.
 *
 * @param doc - A doc that has passed `createCanvasParser` (see above); its tree order becomes the z-order
 * @param mapper - The per-canvas object mapper registry; an object of a type it does not carry is held
 *   as an opaque object rather than mapped
 * @param contentResizer - The per-canvas content-resizer registry; a type registered there has its
 *   box re-derived here from the content it holds. A registry holding nothing leaves every box
 *   exactly as the doc stored it
 */
export const canvasToState = (
	doc: CanvasDoc,
	mapper: ObjectMapperRegistry,
	contentResizer: ObjectContentResizerRegistry,
): CanvasState => buildCanvasState(doc, mapper, contentResizer, null).state;

/**
 * What {@link canvasToStateReusing} may keep instead of rebuilding: the states
 * the canvas holds now, and the document they correspond to.
 */
export type CanvasStateReuseSource = {
	/**
	 * The document `committedObjects` was built from, or converts to
	 * (`canvasToDoc`). Each incoming object is compared with the node of the same
	 * id here.
	 */
	referenceDoc: CanvasDoc;
	/** The objects `referenceDoc` stands for (the present history entry's; projectSnapshotToScope). */
	committedObjects: Readonly<Record<string, ObjectState>>;
	/**
	 * The objects on screen. Only a state that is still the committed one is
	 * reused; one that moved on since (a drag preview, a re-measure) is rebuilt.
	 */
	liveObjects: Readonly<Record<string, ObjectState>>;
	/**
	 * True when the committed states were measured under an older text
	 * measurement generation than the current one: each reused state then goes
	 * through its content resizer again, as a rebuilt one does.
	 */
	remeasure: boolean;
};

/** What {@link canvasToStateReusing} returns. */
export type ReusingCanvasStateResult = {
	/** The state of the incoming document; equal to what {@link canvasToState} builds. */
	state: CanvasState;
	/**
	 * Whether the incoming document holds the same JSON as `referenceDoc`, key
	 * order aside: nothing to adopt.
	 */
	isSameAsReference: boolean;
};

/**
 * {@link canvasToState} for a new version of the document already on the
 * canvas, keeping every object state the change leaves alone: the per-object
 * caches downstream (memoized renders, connector routes, text layout) hit for
 * those, as they do after an undo.
 *
 * An object keeps its live state when its node equals the reference node of
 * the same id ({@link isSameJsonValue}), it sits under the same parent, and the
 * live state is still the committed one. A group keeps its state only when its
 * own fields match and it keeps every child, in the same order; otherwise it is
 * rebuilt around its children, each judged on its own. Opaque objects are
 * placed afresh, as {@link canvasToState} does. A reused state is never written
 * to.
 *
 * The result equals a rebuild because an equal reference node maps to the
 * state the canvas holds: exactly so when `referenceDoc` is the document the
 * states were built from, and by the mapper round trip
 * (`toState(toDoc(state))` equals `state`) when it was converted from them.
 * One exception: an auto-height box whose height nothing derives keeps its
 * last measured height (resizeAutoHeightStateToContent), where a rebuild
 * starts from the one-line fallback; undo and REMEASURE_TEXT keep it the same
 * way, so nothing jumps.
 *
 * @param doc - A doc that has passed `createCanvasParser` (see {@link canvasToState})
 * @param mapper - The per-canvas object mapper registry, the one the reused states were built with
 * @param contentResizer - The per-canvas content-resizer registry
 * @param reuse - The states the canvas holds and the document they stand for
 */
export const canvasToStateReusing = (
	doc: CanvasDoc,
	mapper: ObjectMapperRegistry,
	contentResizer: ObjectContentResizerRegistry,
	reuse: CanvasStateReuseSource,
): ReusingCanvasStateResult =>
	buildCanvasState(doc, mapper, contentResizer, reuse);

/** Ids of a container's members in order, compared with another container's. */
const hasSameIds = (
	leftDocs: readonly ObjectDoc[],
	rightDocs: readonly ObjectDoc[],
): boolean =>
	leftDocs.length === rightDocs.length &&
	leftDocs.every((leftDoc, index) => leftDoc.id === rightDocs[index].id);

const hasSameChildIds = (
	leftIds: readonly string[],
	rightIds: readonly string[],
): boolean =>
	leftIds.length === rightIds.length &&
	leftIds.every((leftId, index) => leftId === rightIds[index]);

/** Every node of the document by id, at every depth, opaque ones included. */
const indexDocNodes = (
	root: readonly ObjectDoc[],
	isParentType: (type: ObjectType) => boolean,
): Map<string, ObjectDoc> => {
	const nodes = new Map<string, ObjectDoc>();
	const visit = (objectDoc: ObjectDoc): void => {
		nodes.set(objectDoc.id, objectDoc);
		readChildDocs(objectDoc, isParentType).forEach(visit);
	};
	root.forEach(visit);
	return nodes;
};

/**
 * The one pass behind {@link canvasToState} and {@link canvasToStateReusing}:
 * with `reuse` null every object is mapped, and `isSameAsReference` is false.
 */
const buildCanvasState = (
	doc: CanvasDoc,
	mapper: ObjectMapperRegistry,
	contentResizer: ObjectContentResizerRegistry,
	reuse: CanvasStateReuseSource | null,
): ReusingCanvasStateResult => {
	const objects: Record<string, ObjectState> = {};

	// Memo shared across this single bottom-up pass: group ID → collected child
	// points. Lets a parent group reuse a nested group's points instead of
	// re-traversing its subtree, keeping the whole pass O(N) instead of
	// O(N × nesting depth). See calculateGroupOrientedBounds.
	const groupPointCache = new Map<string, Point[]>();

	const isParentType = (type: ObjectType): boolean =>
		holdsChildren(mapper.getFeatures(type));

	const opaqueDocs = collectOpaqueDocs(
		doc.root,
		(type) => mapper.hasType(type),
		isParentType,
	);
	const opaqueObjects: OpaqueObjectPlacement[] = [];

	const referenceNodes = reuse
		? indexDocNodes(reuse.referenceDoc.root, isParentType)
		: null;
	// Cleared by the first difference the pass meets. Every node is compared with
	// the reference node of its id, and each container's member ids in order, so
	// a pass that clears nothing has walked two equal trees.
	let isSameAsReference =
		reuse !== null &&
		reuse.referenceDoc.version === doc.version &&
		isSameJsonValue(reuse.referenceDoc.meta, doc.meta) &&
		isSameJsonValue(reuse.referenceDoc.background, doc.background) &&
		isSameJsonValue(reuse.referenceDoc.view, doc.view) &&
		hasSameIds(reuse.referenceDoc.root, doc.root);

	const resizeToContent = (objState: ObjectState): ObjectState => {
		// The registration wraps each resizer with its type's own text-style
		// defaults, so the context this hands over carries nothing of its own.
		const resizer = contentResizer.get(objState.type);
		return resizer ? resizer(objState, {}) : objState;
	};

	// Freshly mapped, so this pass owns it and may write its parent.
	const mapObject = (
		objDoc: ObjectDoc,
		parentId: string | undefined,
	): ObjectState => {
		const objState = resizeToContent(mapper.toState(objDoc));
		objState.parentId = parentId;
		return objState;
	};

	// The live state of `objDoc` when it may stand for the node (see
	// canvasToStateReusing), after the re-measure a stale one needs; undefined
	// when it has to be mapped. Also records whether the node matched.
	const findReusableState = (
		objDoc: ObjectDoc,
		parentId: string | undefined,
	): ObjectState | undefined => {
		if (reuse === null || referenceNodes === null) {
			return undefined;
		}
		const referenceNode = referenceNodes.get(objDoc.id);
		const isParent = isParentType(objDoc.type);
		const isSameNode =
			referenceNode !== undefined &&
			(isParent
				? isParentType(referenceNode.type) &&
					hasSameIds(
						readChildDocs(referenceNode, isParentType),
						readChildDocs(objDoc, isParentType),
					) &&
					isSameJsonFieldsExcept(referenceNode, objDoc, "children")
				: isSameJsonValue(referenceNode, objDoc));
		if (!isSameNode) {
			isSameAsReference = false;
			return undefined;
		}
		const liveState = reuse.liveObjects[objDoc.id];
		if (
			liveState === undefined ||
			liveState !== reuse.committedObjects[objDoc.id] ||
			liveState.parentId !== parentId
		) {
			return undefined;
		}
		return reuse.remeasure ? resizeToContent(liveState) : liveState;
	};

	// Recurse over the validated tree. It is finite and cannot encode a
	// parent/child cycle, so no recursion guard is needed; ID uniqueness and
	// reference integrity are the validator's responsibility. Returns the ID.
	const processObject = (
		objDoc: ObjectDoc,
		parentId: string | undefined,
	): string => {
		const reusableState = findReusableState(objDoc, parentId);
		// For a parent the slot is taken ahead of its children, so the map lists a
		// parent before its members whichever way the parent is settled below.
		objects[objDoc.id] = reusableState ?? mapObject(objDoc, parentId);
		if (!isParentType(objDoc.type)) {
			return objDoc.id;
		}

		// State holds children as a flat ID list; the nested Docs are recursed.
		// None of them is opaque: a parent holding one is held aside whole
		// (collectOpaqueDocs).
		const childIds = readChildDocs(objDoc, isParentType).map((childDoc) =>
			processObject(childDoc, objDoc.id),
		);

		// Kept whole only while every member is the live one, in the live order:
		// its stored bounds were derived from exactly those.
		const liveGroupState = reusableState as GroupState | undefined;
		if (
			objDoc.type === "group" &&
			liveGroupState !== undefined &&
			liveGroupState === reuse?.liveObjects[objDoc.id] &&
			hasSameChildIds(liveGroupState.childIds, childIds) &&
			childIds.every(
				(childId) => objects[childId] === reuse.liveObjects[childId],
			)
		) {
			return objDoc.id;
		}

		const parentState = (
			reusableState === undefined
				? objects[objDoc.id]
				: mapObject(objDoc, parentId)
		) as ParentState;
		parentState.childIds = childIds;
		objects[objDoc.id] = parentState;
		if (objDoc.type !== "group") {
			return objDoc.id;
		}

		const groupState = parentState as GroupState;
		const bounds = calculateGroupOrientedBounds(
			objects,
			groupState.id,
			groupPointCache,
		);
		if (bounds) {
			objects[groupState.id] = {
				...groupState,
				cx: bounds.cx,
				cy: bounds.cy,
				width: bounds.width,
				height: bounds.height,
			} as GroupState;
		}

		return objDoc.id;
	};

	// root is a mixed array of objects and connectors, and its order is the
	// z-order as-is. The connector invariant (at least one endpoint is owned)
	// is already guaranteed by checkSemantics at the boundary, so it is not
	// re-checked here.
	// The root is the one container an opaque object is placed in: any other is
	// inside an opaque object held whole (collectOpaqueDocs).
	// Its place shares the root's id list, which is complete by the time anything
	// reads it.
	const rootIds: string[] = [];
	doc.root.forEach((rootDoc) => {
		if (!opaqueDocs.has(rootDoc)) {
			rootIds.push(processObject(rootDoc, undefined));
			return;
		}
		if (
			isSameAsReference &&
			!isSameJsonValue(referenceNodes?.get(rootDoc.id), rootDoc)
		) {
			isSameAsReference = false;
		}
		opaqueObjects.push({
			doc: rootDoc as OpaqueObjectDoc,
			loadedPlace: {
				knownSiblingIds: rootIds,
				precedingSiblingCount: rootIds.length,
			},
		});
	});

	return {
		state: {
			objects,
			rootIds,
			meta: doc.meta === undefined ? undefined : MetaMapper.toState(doc.meta),
			background: doc.background,
			view: doc.view,
			...(opaqueObjects.length > 0 ? { opaqueObjects } : {}),
		},
		isSameAsReference,
	};
};

/** A node {@link canvasToDoc} returned, with the child nodes it was built around for a parent. */
type ConvertedNode = {
	doc: ObjectDoc;
	/** The parent's `children` as built; undefined for a leaf. */
	children: readonly ObjectDoc[] | undefined;
};

/**
 * Which document of a file a {@link canvasToDoc} call converts: the file's own,
 * or the one a canvas object holds. A save made while editing inside a canvas
 * object converts both, one after the other.
 */
export type ConvertedDocumentKind = "file" | "nested";

/** The nodes one {@link canvasToDoc} call built or reused, by the state each was built from. */
type ConvertedNodes = Map<ObjectState, ConvertedNode>;

/**
 * How many of the last conversions of each kind are kept. Two of nested
 * documents, since a drag from one canvas object into another converts both and
 * goes on in the second.
 */
const KEPT_CONVERSION_COUNTS: Record<ConvertedDocumentKind, number> = {
	file: 1,
	nested: 2,
};

/**
 * The nodes of the last {@link canvasToDoc} calls per kind of document and
 * mapper registry, the latest call first. Only so many conversions are kept
 * ({@link KEPT_CONVERSION_COUNTS}), so a history entry's states pin no node once
 * that many more of its kind ran; the slot itself holds those states and nodes
 * for as long as the registry lives. A kept node is fresh while a state is never
 * written once handed out (canvasToStateReusing, CanvasTypes' DocSnapshot),
 * `toDoc` follows StateToDocMapper's contract, and a registry's mappers stay as
 * `createCanvasRegistries` registered them.
 */
const previousNodesByKind: Record<
	ConvertedDocumentKind,
	WeakMap<ObjectMapperRegistry, readonly ConvertedNodes[]>
> = {
	file: new WeakMap(),
	nested: new WeakMap(),
};

/**
 * Converts CanvasState (flat structure) to CanvasDoc (tree structure).
 * This reconstructs the tree for serialization/storage.
 * Only the object map, root order, document meta, surface background, display
 * declaration and opaque objects are read, so any state carrying those fields (e.g. a DocSnapshot
 * source) can be converted. The opaque objects go back where they sat
 * ({@link restoreOpaqueObjects}).
 *
 * An object node is the one a kept call with the same mapper and `kind`
 * ({@link previousNodesByKind}) built from the same state, and for a parent
 * around the same child nodes in order; so the documents of two successive
 * states share every node their change left alone, and no node may be written to.
 *
 * @param state - Any state carrying the fields above
 * @param mapper - The per-canvas object mapper registry
 * @param kind - Which document of the file `state` is; decides only which kept
 *   conversions the nodes are reused from, never what is written
 */
export const canvasToDoc = (
	state: Pick<
		CanvasState,
		"objects" | "rootIds" | "meta" | "background" | "view" | "opaqueObjects"
	>,
	mapper: ObjectMapperRegistry,
	kind: ConvertedDocumentKind,
): CanvasDoc => {
	const previousNodesByMapper = previousNodesByKind[kind];
	const previousConversions = previousNodesByMapper.get(mapper) ?? [];
	const findPreviousNode = (
		objState: ObjectState,
	): ConvertedNode | undefined => {
		for (const previousNodes of previousConversions) {
			const previousNode = previousNodes.get(objState);
			if (previousNode !== undefined) {
				return previousNode;
			}
		}
		return undefined;
	};
	const convertedNodes: ConvertedNodes = new Map();

	// Helper to reconstruct an object tree from an ID.
	// The flat state is always internally consistent (index matches objects,
	// childIds are acyclic), so it carries no defense against missing IDs or
	// cycles.
	const reconstructObject = (id: string): ObjectDoc => {
		const objState = state.objects[id];

		if (!isParentState(objState)) {
			const objDoc = findPreviousNode(objState)?.doc ?? mapper.toDoc(objState);
			convertedNodes.set(objState, { doc: objDoc, children: undefined });
			return objDoc;
		}

		// A member that changed leaves its parent's state as it was, so the
		// parent's node is kept only while every child node is too.
		const children = objState.childIds.map((childId) =>
			reconstructObject(childId),
		);
		const previousNode = findPreviousNode(objState);
		if (
			previousNode?.children !== undefined &&
			previousNode.children.length === children.length &&
			previousNode.children.every(
				(previousChild, index) => previousChild === children[index],
			)
		) {
			convertedNodes.set(objState, previousNode);
			return previousNode.doc;
		}

		// Each mapper converts only its own properties; child recursion is
		// managed centrally here (docs/02-architecture.md).
		const parentDoc = mapper.toDoc(objState) as ObjectDoc & {
			children: ObjectDoc[];
		};
		parentDoc.children = children;
		convertedNodes.set(objState, { doc: parentDoc, children });
		return parentDoc;
	};

	// Never kept: restoreOpaqueObjects rewrites it in place.
	const rootDocs = state.rootIds.map((id) => reconstructObject(id));
	previousNodesByMapper.set(
		mapper,
		[convertedNodes, ...previousConversions].slice(
			0,
			KEPT_CONVERSION_COUNTS[kind],
		),
	);

	return {
		version: 1,
		// Same rule as background below. Written ahead of `root` so a reader that
		// cuts a long document off still sees what it is called.
		...(state.meta !== undefined ? { meta: MetaMapper.toDoc(state.meta) } : {}),
		// Only emitted when set, so a doc that never had a background round-trips
		// byte-identically (absent = follow theme).
		...(state.background !== undefined ? { background: state.background } : {}),
		// Same rule as background: a doc that never declared a view round-trips
		// byte-identically.
		...(state.view !== undefined ? { view: state.view } : {}),
		// root is a single array mixing objects and connectors in z-order.
		root:
			state.opaqueObjects !== undefined && state.opaqueObjects.length > 0
				? restoreOpaqueObjects(rootDocs, state.opaqueObjects, (type) =>
						holdsChildren(mapper.getFeatures(type)),
					)
				: rootDocs,
	};
};
