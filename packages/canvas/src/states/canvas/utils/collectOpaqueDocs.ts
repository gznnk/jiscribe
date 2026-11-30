import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import { ConnectorFeatures } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";

import { readEndpointOwnerId } from "../../utils/readEndpointOwnerId";

/** A doc node of a type holding objects (a group, a flow). */
type ContainerDoc = ObjectDoc & { children: ObjectDoc[] };

/**
 * The docs a canvas holds aside as opaque objects rather than mapping them into
 * state. Three kinds, each needing the ones before it:
 *   - an object whose type the canvas has no mapper for
 *   - a group every child of which is opaque: it would be a group with nothing
 *     to draw, so it is held whole, children included. A flow is drawn whatever
 *     it holds, so it stays mapped and only its opaque children are held aside
 *   - a connector with an end on an object the state will not hold, since
 *     nothing could resolve where that end is
 *
 * Nothing inside an opaque doc is visited, so a doc nested in one is not in the
 * set on its own: it goes wherever its opaque ancestor goes.
 *
 * @param root - The document's root, as the parser accepted it
 * @param isKnownType - Whether the canvas maps objects of a type into state
 * @param readChildrenKind - The `features.children` a known type declares, which
 *   decides the containers walked into; undefined for every other type
 * @returns The opaque docs by identity; empty for a document of known types only
 */
export const collectOpaqueDocs = (
	root: readonly ObjectDoc[],
	isKnownType: (type: ObjectType) => boolean,
	readChildrenKind: (type: ObjectType) => ObjectFeatures["children"],
): ReadonlySet<ObjectDoc> => {
	const opaqueDocs = new Set<ObjectDoc>();

	// Every child is classified, not just the first known one, so a group left
	// holding something still has its opaque children marked.
	const classify = (objectDoc: ObjectDoc): boolean => {
		if (!isKnownType(objectDoc.type)) {
			opaqueDocs.add(objectDoc);
			return true;
		}
		const childrenKind = readChildrenKind(objectDoc.type);
		if (childrenKind !== undefined) {
			const childResults = (objectDoc as ContainerDoc).children.map(classify);
			if (
				childrenKind === "free" &&
				childResults.every((isOpaque) => isOpaque)
			) {
				opaqueDocs.add(objectDoc);
				return true;
			}
		}
		return false;
	};
	root.forEach(classify);

	// A document of known types only — the usual one — is answered here, before
	// anything walks the tree again looking for connectors to take along
	if (opaqueDocs.size === 0) {
		return opaqueDocs;
	}

	const connectors = root.filter(
		(objectDoc) =>
			objectDoc.type === ConnectorFeatures.type && !opaqueDocs.has(objectDoc),
	);
	if (connectors.length === 0) {
		return opaqueDocs;
	}

	const heldIds = new Set<string>();
	const collectHeldIds = (siblings: readonly ObjectDoc[]): void => {
		siblings.forEach((objectDoc) => {
			if (opaqueDocs.has(objectDoc)) {
				return;
			}
			heldIds.add(objectDoc.id);
			if (readChildrenKind(objectDoc.type) !== undefined) {
				collectHeldIds((objectDoc as ContainerDoc).children);
			}
		});
	};
	collectHeldIds(root);

	connectors.forEach((connectorDoc) => {
		const endpoints = connectorDoc as ObjectDoc & {
			source?: unknown;
			target?: unknown;
		};
		const isHeldEnd = (endpoint: unknown): boolean => {
			const ownerId = readEndpointOwnerId(endpoint);
			return ownerId === undefined || heldIds.has(ownerId);
		};
		if (!isHeldEnd(endpoints.source) || !isHeldEnd(endpoints.target)) {
			opaqueDocs.add(connectorDoc);
		}
	});
	return opaqueDocs;
};
