import { isArray, isObject, isString } from "@jiscribe/basic-validators";
import type {
	CanvasDoc,
	ObjectDoc,
	ObjectDocValidatorRegistry,
} from "@jiscribe/doc";
import {
	checkEmbeddedDoc,
	holdsChildren,
	readChildren,
	readEmbeddedDoc,
} from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";
import { isPoint } from "@jiscribe/geometry";

import type { ObjectState } from "../../../states/objects/base/ObjectState";
import { isParentState } from "../../../states/objects/base/ParentState";
import {
	isEmbeddedCanvasState,
	type EmbeddedCanvasState,
} from "../../../states/objects/primitives/canvas/EmbeddedCanvasState";
import type { ObjectMapperRegistry } from "../../../states/registry/ObjectMapperRegistry";
import type { ObjectStateValidatorRegistry } from "../../../states/registry/ObjectStateValidatorRegistry";
import { EMBEDDED_DOC_TREE_DEFINITIONS } from "../../utils/tree/embeddedDocTreeDefinitions";

/**
 * Serialized payload written to and read from the system clipboard on copy/paste.
 * Carries a self-contained set of top-level elements plus their descendants, keyed by id,
 * along with their z-order and the copy-time center.
 */
export type ClipboardData = {
	__type: "jiscribe-canvas-clipboard";
	version: 1;
	objects: Record<string, ObjectState>;
	/**
	 * IDs of the copied top-level elements (objects + connectors), ordered by z-order
	 * (back → front). Connectors are mixed in here rather than kept in a separate array
	 * (same representation as state's rootIds).
	 * On paste, elements are stacked toward the front in this order, preserving the
	 * relative stacking order of the copied set.
	 */
	rootIds: string[];
	/**
	 * Selection center at copy time. Part of the v1 format but not read back: paste
	 * derives the center from the objects, since a foreign clipboard can carry any value here.
	 */
	center: Point;
};

/**
 * Type guard for {@link ClipboardData}. Treats the value as untrusted input and validates
 * type, version, per-object schema, key↔id consistency, `childIds` only on a type
 * declaring children, referential self-containment, the forest shape and acyclicity
 * of childIds before accepting it.
 *
 * What the code after it may assume of an accepted payload: every id in `childIds`,
 * `rootIds` and a connector end's owner is a key of `objects`; the objects form a forest
 * whose roots are exactly `rootIds`, each named there once: every other object is listed
 * by exactly one parent, once, and no cycle runs through `childIds`, so a walk down the
 * tree visits each object once; inside the payload `parentId` and `childIds` agree (a
 * listed object's `parentId` names the parent listing it, and no other object's names
 * an object of the payload), so a walk up `parentId` ends. A root may
 * still carry a `parentId` naming nothing in the payload, which cloneObjects drops.
 *
 * `objectStateValidator` and `objectMapper` are the canvas's own registries, passed
 * in so this untrusted-input guard reads no module-level singleton (#165).
 * `objectMapper` is read for each type's declaration (holdsChildren), never the
 * `features` a pasted object carries.
 *
 * An embedded canvas's document is checked for its shape only;
 * {@link normalizeClipboardEmbeddedDocs} checks what it holds.
 */
export const isClipboardData = (
	value: unknown,
	objectStateValidator: ObjectStateValidatorRegistry,
	objectMapper: ObjectMapperRegistry,
): value is ClipboardData => {
	if (!isObject(value)) {
		return false;
	}
	const v = value as Record<string, unknown>;

	if (v.__type !== "jiscribe-canvas-clipboard") {
		return false;
	}
	if (v.version !== 1) {
		return false;
	}
	if (!isPoint(v.center)) {
		return false;
	}
	if (!isArray(v.rootIds) || !(v.rootIds as unknown[]).every(isString)) {
		return false;
	}

	if (!isObject(v.objects)) {
		return false;
	}
	const objects = v.objects as Record<string, unknown>;
	for (const [key, obj] of Object.entries(objects)) {
		if (!isObject(obj)) {
			return false;
		}
		const o = obj as Record<string, unknown>;
		if (!isString(o.type)) {
			return false;
		}
		// Strict per-type validation is delegated to the registry (covers id / various fields / CSS safety).
		// Unregistered types are rejected. The registry is the canvas's own bundle.
		if (!objectStateValidator.validate(o.type, o)) {
			return false;
		}
		// Downstream code takes any state holding a `childIds` array for a parent
		// (isParentState), and a per-type validator lets unknown keys through.
		if ("childIds" in o && !holdsChildren(objectMapper.getFeatures(o.type))) {
			return false;
		}
		// `objects` is a map keyed by id (CopyCommand). childIds / endpoint owner /
		// rootIds resolve references by object id, so self-containment (below) does not hold
		// unless the key matches the id. Reject tampered data where key ≠ id here.
		if (o.id !== key) {
			return false;
		}
	}

	const objectKeys = new Set(Object.keys(objects));
	if (!(v.rootIds as string[]).every((id) => objectKeys.has(id))) {
		return false;
	}

	// Referential integrity (self-containment): the clipboard is untrusted input (any app can write it).
	// As with rootIds, verify that childIds and connector endpoint owner.id are closed within
	// the `objects` key set. Letting these through could trigger cloneObjects' id-remap fallback
	// (`?? id`) on the untrusted path, causing a reference hijack that pulls existing objects on the
	// destination canvas in as children of a new group or as connection targets.
	if (!isSelfContained(objects, objectKeys)) {
		return false;
	}

	// A forest rooted at rootIds: a parent listing a child twice, or two parents sharing one, lets
	// a payload of a few dozen nested parents each naming the next twice make every walk down the
	// tree (moveObjectTree and the like) exponential in the nesting depth; a parentId no childIds
	// agrees with (a group naming itself) makes every walk up the tree (countGroupDepth,
	// walkParentChain) endless; a root named twice, or also listed by a parent, makes cloneObjects
	// move its subtree again for each mention.
	if (!isForestUnderRootIds(objects, v.rootIds as string[])) {
		return false;
	}

	// Acyclicity: cyclic childIds (self-references / mutual references) injected from an untrusted
	// clipboard cause infinite recursion in recursive consumers (ObjectsRenderer's rendering,
	// createMultiSelectGroup's bounds computation, hasSelectedDescendants' selection check, etc.),
	// leading to stack overflow → tab crash (DoS). Since guarding is done only at the external
	// boundary, reject cycles here so downstream consumers can assume acyclicity.
	if (!isAcyclicChildIds(objects)) {
		return false;
	}

	return true;
};

/** Every object id an embedded document uses, groups' children and the documents of the canvases in it included. */
const collectEmbeddedDocIds = (doc: CanvasDoc, ids: Set<string>): void => {
	const visit = (objects: readonly ObjectDoc[]): void => {
		objects.forEach((object) => {
			ids.add(object.id);
			const embeddedDoc = readEmbeddedDoc(
				object,
				EMBEDDED_DOC_TREE_DEFINITIONS,
			);
			if (embeddedDoc !== null) {
				collectEmbeddedDocIds(embeddedDoc, ids);
			}
			visit(readChildren(object, EMBEDDED_DOC_TREE_DEFINITIONS));
		});
	};
	visit(doc.root);
};

/**
 * Runs the parser's full check on the document of every embedded canvas in a
 * payload {@link isClipboardData} accepted, which checks only that each has the
 * shape of a document: what an embedded document holds is checked against the types
 * the canvas maps, and that takes a registry the per-type state validators do not
 * have.
 *
 * A document is checked against every id the payload uses outside it — the
 * payload's own objects, the canvas holding it, and the documents checked before it — so
 * no id repeats anywhere in what is pasted. The pasted copies get fresh ids
 * (cloneObjects), but only a payload that is one valid file can be copied as one.
 *
 * @param data - A payload {@link isClipboardData} accepted; not mutated
 * @param readDocValidatorRegistry - Hands out the canvas's doc validators
 *   (createCanvasDocValidatorRegistry); called only when the payload holds an
 *   embedded canvas, so a paste of anything else builds none
 * @returns The payload with each embedded canvas holding the normalized copy of its
 *   document (checkEmbeddedDoc), the same object when it holds none; null when any
 *   document is refused, which refuses the whole payload as an invalid object would
 */
export const normalizeClipboardEmbeddedDocs = (
	data: ClipboardData,
	readDocValidatorRegistry: () => ObjectDocValidatorRegistry,
): ClipboardData | null => {
	const embeddedCanvasIds = Object.keys(data.objects).filter((id) =>
		isEmbeddedCanvasState(data.objects[id]),
	);
	if (embeddedCanvasIds.length === 0) {
		return data;
	}
	const registry = readDocValidatorRegistry();
	const usedIds = new Set(Object.keys(data.objects));
	const normalizedObjects = { ...data.objects };
	for (const id of embeddedCanvasIds) {
		const embeddedCanvas = data.objects[id] as EmbeddedCanvasState;
		const result = checkEmbeddedDoc(embeddedCanvas.doc, registry, usedIds);
		if (result.kind !== "ok") {
			return null;
		}
		collectEmbeddedDocIds(result.doc, usedIds);
		normalizedObjects[id] = {
			...embeddedCanvas,
			doc: result.doc,
		} as ObjectState;
	}
	return { ...data, objects: normalizedObjects };
};

/**
 * Verifies that all childIds and connector endpoint owner.id values are closed
 * within the `objects` key set (= the objects it itself contains).
 * Per-type validity of each object is already verified before this call, so here we only
 * check the existence of referenced targets.
 */
function isSelfContained(
	objects: Record<string, unknown>,
	objectKeys: Set<string>,
): boolean {
	for (const obj of Object.values(objects)) {
		const o = obj as Record<string, unknown>;

		if (isParentState(o)) {
			if (!o.childIds.every((childId) => objectKeys.has(childId))) {
				return false;
			}
		} else if (o.type === "connector") {
			const sourceOwnerId = (o.source as { owner?: { id?: string } }).owner?.id;
			const targetOwnerId = (o.target as { owner?: { id?: string } }).owner?.id;
			if (sourceOwnerId !== undefined && !objectKeys.has(sourceOwnerId)) {
				return false;
			}
			if (targetOwnerId !== undefined && !objectKeys.has(targetOwnerId)) {
				return false;
			}
		}
	}

	return true;
}

/**
 * Verifies that `objects` is a forest whose roots are exactly `rootIds`, as CopyCommand
 * writes it (collectSelectionSubset):
 *   - no id appears in `childIds` more than once across the whole payload, neither twice
 *     in one parent nor under two parents;
 *   - a listed object's `parentId` names the parent listing it, and no other object's
 *     names an object of the payload. A root's `parentId` naming nothing in the payload
 *     is left to cloneObjects, which drops it;
 *   - `rootIds` names each root once, and no root is listed by a parent;
 *   - every object is a root or listed by a parent, so none is promoted to the top
 *     level a second way (cloneObjects' detached ids).
 * The caller has checked that every id in `childIds` and `rootIds` is a key of
 * `objects`. One pass over every `childIds`, one over the objects and one over `rootIds`.
 */
function isForestUnderRootIds(
	objects: Record<string, unknown>,
	rootIds: readonly string[],
): boolean {
	const parentIdByChildId = new Map<string, string>();
	for (const [parentId, obj] of Object.entries(objects)) {
		if (!isParentState(obj)) {
			continue;
		}
		for (const childId of obj.childIds) {
			if (parentIdByChildId.has(childId)) {
				return false;
			}
			parentIdByChildId.set(childId, parentId);
		}
	}

	for (const [id, obj] of Object.entries(objects)) {
		const { parentId } = obj as Record<string, unknown>;
		const listingParentId = parentIdByChildId.get(id);
		if (listingParentId !== undefined) {
			if (parentId !== listingParentId) {
				return false;
			}
		} else if (
			typeof parentId === "string" &&
			Object.hasOwn(objects, parentId)
		) {
			return false;
		}
	}

	const rootIdSet = new Set(rootIds);
	if (rootIdSet.size !== rootIds.length) {
		return false;
	}
	for (const rootId of rootIds) {
		if (parentIdByChildId.has(rootId)) {
			return false;
		}
	}
	// Roots and listed objects are disjoint keys of `objects`, so covering every key is a count.
	return (
		rootIdSet.size + parentIdByChildId.size === Object.keys(objects).length
	);
}

/**
 * Verifies that the graph formed by childIds is acyclic.
 * Existence of referenced targets is already verified by isSelfContained, so here we only
 * check for cycles. Reaching a node that is currently being visited (VISITING) again is treated
 * as a cycle. Since each node is not revisited after being finalized (VISITED), the validation
 * function itself terminates in a finite number of steps even on cyclic data.
 */
function isAcyclicChildIds(objects: Record<string, unknown>): boolean {
	const VISITING = 1;
	const VISITED = 2;
	const states = new Map<string, number>();

	const visit = (id: string): boolean => {
		const state = states.get(id);
		if (state === VISITED) {
			return true;
		}
		if (state === VISITING) {
			return false; // reached a node still being visited = cycle
		}

		const obj = objects[id];
		// an object holding no childIds array (or an unknown id) is a leaf
		if (!isParentState(obj)) {
			states.set(id, VISITED);
			return true;
		}

		states.set(id, VISITING);
		for (const childId of obj.childIds) {
			if (!visit(childId)) {
				return false;
			}
		}
		states.set(id, VISITED);
		return true;
	};

	for (const id of Object.keys(objects)) {
		if (!visit(id)) {
			return false;
		}
	}
	return true;
}
