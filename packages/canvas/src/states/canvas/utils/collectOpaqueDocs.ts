import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import { ConnectorFeatures } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";

import { readChildDocs } from "./readChildDocs";
import { readEndpointOwnerId } from "../../utils/readEndpointOwnerId";

/**
 * The docs a canvas holds aside as opaque objects rather than mapping them into
 * state. Three kinds, each needing the ones before it:
 *   - an object whose type the canvas has no mapper for
 *   - a parent (a type holding children) with an opaque object anywhere below
 *     it: it is held whole, children included, so the state never holds a
 *     parent whose document node has members the state lacks. Held this way out to the root, so the
 *     outermost opaque doc of any nest sits in the root; the ones below it are
 *     in the set too and go with it
 *   - a connector with an end on an object the state will not hold, since
 *     nothing could resolve where that end is
 *
 * Nothing inside an object of an unknown type is visited, so a doc nested in one
 * is not in the set on its own: it goes wherever its opaque ancestor goes.
 *
 * @param root - The document's root, as the parser accepted it
 * @param isKnownType - Whether the canvas maps objects of a type into state
 * @param isParentType - Whether a type holds children (see readChildDocs); only
 *   asked of a type `isKnownType` accepts
 * @returns The opaque docs by identity; empty for a document of known types only
 */
export const collectOpaqueDocs = (
	root: readonly ObjectDoc[],
	isKnownType: (type: ObjectType) => boolean,
	isParentType: (type: ObjectType) => boolean,
): ReadonlySet<ObjectDoc> => {
	const opaqueDocs = new Set<ObjectDoc>();

	const classify = (objectDoc: ObjectDoc): boolean => {
		if (!isKnownType(objectDoc.type)) {
			opaqueDocs.add(objectDoc);
			return true;
		}
		const childDocs = readChildDocs(objectDoc, isParentType);
		if (childDocs.length === 0) {
			return false;
		}
		// Every child is classified, an opaque one ahead of the rest included.
		const childResults = childDocs.map(classify);
		if (childResults.some((isOpaque) => isOpaque)) {
			opaqueDocs.add(objectDoc);
			return true;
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
			collectHeldIds(readChildDocs(objectDoc, isParentType));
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
