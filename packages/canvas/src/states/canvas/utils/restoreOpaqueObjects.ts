import { isArray, isObject } from "@jiscribe/basic-validators";
import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import { ConnectorFeatures } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";

import { readChildDocs } from "./readChildDocs";
import { readEndpointOwnerId } from "../../utils/readEndpointOwnerId";
import type {
	OpaqueObjectLoadedPlace,
	OpaqueObjectPlacement,
} from "../OpaqueObjectPlacement";

/** Adds the ids of `value` and of everything reachable through `children` arrays. */
const collectNestedIds = (value: unknown, ids: Set<string>): void => {
	if (!isObject(value)) {
		return;
	}
	if (typeof value.id === "string") {
		ids.add(value.id);
	}
	if (isArray(value.children)) {
		value.children.forEach((child) => collectNestedIds(child, ids));
	}
};

/**
 * The root child an opaque object goes right after: the nearest object drawn
 * before it at load that still sits in the root; undefined for the back.
 */
const resolveAfterId = (
	loadedPlace: OpaqueObjectLoadedPlace,
	rootChildIds: ReadonlySet<string>,
): string | undefined => {
	for (
		let index = loadedPlace.precedingSiblingCount - 1;
		index >= 0;
		index -= 1
	) {
		const precedingId = loadedPlace.knownSiblingIds[index];
		if (rootChildIds.has(precedingId)) {
			return precedingId;
		}
	}
	return undefined;
};

/**
 * Puts the opaque objects back into the root of a document tree rebuilt from
 * state, each where it sat among its siblings (see
 * {@link OpaqueObjectPlacement.loadedPlace}).
 *
 * An opaque connector with an end on an object that is no longer in the tree is
 * left out, the way deleting a shape takes its connectors on the canvas; kept,
 * it would leave the document with a dangling reference the parser rejects.
 *
 * @param root - The rebuilt root, fresh from `canvasToDoc`, since it is spliced
 *   in place; every object in it of a type `isParentType` accepts must carry a
 *   `children` array
 * @param placements - The state's opaque objects, in document order; objects
 *   that go back to the same point keep that order
 * @param isParentType - Whether a type holds children (see readChildDocs)
 * @returns `root`, now holding the opaque objects
 */
export const restoreOpaqueObjects = (
	root: ObjectDoc[],
	placements: readonly OpaqueObjectPlacement[],
	isParentType: (type: ObjectType) => boolean,
): ObjectDoc[] => {
	const presentIds = new Set<string>();
	const indexTree = (children: readonly ObjectDoc[]): void => {
		children.forEach((child) => {
			presentIds.add(child.id);
			indexTree(readChildDocs(child, isParentType));
		});
	};
	indexTree(root);
	const rootChildIds = new Set(root.map(({ id }) => id));

	placements.forEach(({ doc }) => {
		if (doc.type !== ConnectorFeatures.type) {
			collectNestedIds(doc, presentIds);
		}
	});
	const isPresentEnd = (endpoint: unknown): boolean => {
		const ownerId = readEndpointOwnerId(endpoint);
		return ownerId === undefined || presentIds.has(ownerId);
	};

	const docsByAfterId = new Map<string | undefined, ObjectDoc[]>();
	placements.forEach(({ doc, loadedPlace }) => {
		if (
			doc.type === ConnectorFeatures.type &&
			!(isPresentEnd(doc.source) && isPresentEnd(doc.target))
		) {
			return;
		}
		const afterId = resolveAfterId(loadedPlace, rootChildIds);
		const docsAtPoint = docsByAfterId.get(afterId);
		if (docsAtPoint === undefined) {
			docsByAfterId.set(afterId, [doc]);
		} else {
			docsAtPoint.push(doc);
		}
	});

	if (docsByAfterId.size === 0) {
		return root;
	}
	const merged = [
		...(docsByAfterId.get(undefined) ?? []),
		...root.flatMap((child) => [child, ...(docsByAfterId.get(child.id) ?? [])]),
	];
	root.splice(0, root.length, ...merged);
	return root;
};
