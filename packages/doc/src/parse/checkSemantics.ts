import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../model/objects/base/ObjectRecord";
import type { ConnectorDoc } from "../model/objects/connector/ConnectorDoc";
import type { EndpointRef } from "../model/objects/types/EndpointRef";
import type { ObjectType } from "../model/objects/types/ObjectType";
import type { SemanticDiagnostic } from "../model/types/SemanticDiagnostic";
import type { ObjectDocValidatorRegistry } from "../registries/ObjectDocValidatorRegistry";

/**
 * What one document of the file holds, as far as a connector end in it can see:
 * its own objects and the ids inside its opaque ones.
 */
type DocumentIndex = {
	/** Id of the canvas object holding the document; null for the file's own. */
	holderId: string | null;
	/** The document's `root`. */
	root: readonly ObjectDoc[];
	/** Diagnostic path of `root` (`root`, `root[3].doc.root`). */
	rootPath: string;
	/** id → type of every object in the document, to look a reference target's type up. */
	idToType: Map<string, ObjectType>;
	/**
	 * Ids found inside opaque objects. Their structure is not ours to read, so they are
	 * neither checked for uniqueness nor typed, but a connector may still be attached there.
	 */
	opaqueInnerIds: Set<string>;
};

/**
 * Checks consistency that can only be determined by traversing the whole document.
 * (Per-node types and required fields are handled by checkStructure / each validateXxxDoc.)
 *
 * The file is a set of documents: its own, and the one each nested canvas holds
 * (ObjectFeatures.nestedDoc). Ids are unique across all of them; a connector end
 * resolves only within the connector's own document.
 *
 * - A. ID uniqueness: IDs must not be duplicated across the root tree (including connectors)
 *   and the nested documents, nor be among `usedElsewhereIds`.
 *   Because CanvasDoc is a nested tree, a parent/child cycle cannot occur structurally;
 *   any case that looks like a cycle is really "a different object with the same ID" = an ID duplicate.
 * - B. Connector referential integrity:
 *   - The owner.id of an owned endpoint must exist in the connector's own document (an
 *     object of an unknown type, or one nested inside it, counts: it is kept as an opaque
 *     object, see OpaqueObjectDoc). One that exists in another document of the file is
 *     reported as such
 *   - The referenced object must be a connectable type (group/polyline/polygon/connector are not allowed)
 *   - A self-loop must not use a `center` anchor on either end
 *
 * Self-loops (source and target are the same object) are allowed and drawn as a rectangular loop
 * using a dedicated orthogonal route (see resolveConnectorPoints / routeSelfLoop). That route only
 * works when both ends are pinned to a connectPoint: a `center` anchor resolves to the outline point
 * toward the opposite end, which for a self-loop collapses to null (adjustToOutline fails), leaving
 * the connector silently undrawn. So a self-loop with a center anchor is rejected here.
 *
 * @param doc - A document that passed checkStructure, the file's own or a nested
 *   canvas's checked on its own; a nested document is read off an object of a
 *   type the registry says holds one, in `doc`'s own `root` and groups only
 * @param registry - Decides which types are known, connectable, and hold
 *   children or a nested document
 * @param usedElsewhereIds - Ids already taken outside `doc` in the file it is to
 *   join, each an error where `doc` uses it again; omit when `doc` is the whole file
 * @returns The errors, in document order: the file's own document first, then each
 *   nested one in the order its canvas is met
 */
export function checkSemantics(
	doc: CanvasDoc,
	registry: ObjectDocValidatorRegistry,
	usedElsewhereIds: ReadonlySet<string> = new Set(),
): SemanticDiagnostic[] {
	const errors: SemanticDiagnostic[] = [];
	const seenIds = new Set<string>();
	const documents: DocumentIndex[] = [];

	// --- A. ID uniqueness across every document + build each document's id→type map ---
	const indexDocument = (
		holderId: string | null,
		root: readonly ObjectDoc[],
		rootPath: string,
		isNested: boolean,
	): void => {
		const index: DocumentIndex = {
			holderId,
			root,
			rootPath,
			idToType: new Map(),
			opaqueInnerIds: new Set(),
		};
		documents.push(index);
		// Walked once this document is done, so the documents are indexed in the
		// order the file lists them: its own first.
		const nestedDocuments: Array<{
			holderId: string;
			doc: CanvasDoc;
			path: string;
		}> = [];

		const traverse = (objects: readonly ObjectDoc[], currentPath: string) => {
			objects.forEach((obj, objIndex) => {
				const objPath = `${currentPath}[${objIndex}]`;

				if (seenIds.has(obj.id)) {
					errors.push({
						path: objPath,
						message: `ID "${obj.id}" is duplicated.`,
						severity: "error",
						id: obj.id,
					});
				} else if (usedElsewhereIds.has(obj.id)) {
					errors.push({
						path: objPath,
						message: `ID "${obj.id}" is already used elsewhere in the file.`,
						severity: "error",
						id: obj.id,
					});
				}
				seenIds.add(obj.id);
				index.idToType.set(obj.id, obj.type);

				if (!registry.hasType(obj.type)) {
					collectOpaqueInnerIds(obj, index.opaqueInnerIds);
					return;
				}

				if (registry.holdsChildren(obj.type)) {
					const { children } = obj as ObjectRecord;
					if (children) {
						traverse(children as ObjectDoc[], `${objPath}.children`);
					}
				}

				if (!isNested && registry.holdsNestedDoc(obj.type)) {
					nestedDocuments.push({
						holderId: obj.id,
						doc: (obj as ObjectRecord).doc as CanvasDoc,
						path: `${objPath}.doc`,
					});
				}
			});
		};
		traverse(root, rootPath);

		nestedDocuments.forEach((nested) => {
			indexDocument(
				nested.holderId,
				nested.doc.root,
				`${nested.path}.root`,
				true,
			);
		});
	};

	if (doc.root) {
		indexDocument(null, doc.root, "root", false);
	}

	const findDocumentOf = createDocumentFinder(documents);

	// --- B. Connector referential integrity ---
	// Connectors exist only directly under a document's root (never as children of a group).
	// ID uniqueness and the id→type maps are already handled above, connectors included.
	documents.forEach((document) => {
		document.root.forEach((obj, objIndex) => {
			if (obj.type !== "connector") {
				return;
			}
			const connector = obj as ConnectorDoc;
			const connPath = `${document.rootPath}[${objIndex}]`;

			const sourceErrors = validateEndpoint(
				connector.source,
				`${connPath}.source`,
				document,
				findDocumentOf,
				registry,
			);
			const targetErrors = validateEndpoint(
				connector.target,
				`${connPath}.target`,
				document,
				findDocumentOf,
				registry,
			);
			for (const error of [...sourceErrors, ...targetErrors]) {
				errors.push(error);
			}

			// A self-loop drawn via routeSelfLoop needs both ends pinned to a connectPoint; a center
			// anchor collapses to null and the connector goes silently undrawn. Reject it here.
			// Only judge when both ends are otherwise valid: a broken/non-connectable reference is the
			// real cause and we avoid a misleading "same object" message when an id does not exist.
			if (sourceErrors.length === 0 && targetErrors.length === 0) {
				const sourceOwnerId = connector.source?.owner?.id;
				const targetOwnerId = connector.target?.owner?.id;
				const isSelfLoop =
					sourceOwnerId != null && sourceOwnerId === targetOwnerId;
				const usesCenterAnchor =
					connector.source?.anchor?.kind === "center" ||
					connector.target?.anchor?.kind === "center";
				if (isSelfLoop && usesCenterAnchor) {
					errors.push({
						path: connPath,
						message: `Self-loop connector on object "${sourceOwnerId}" cannot use a center anchor; pin both ends to a connectPoint.`,
						severity: "error",
						id: connector.id,
					});
				}
			}
		});
	});

	return errors;
}

/**
 * Adds every id nested inside an opaque object, whatever the key holding it. Only
 * `children` arrays are descended, as the old unknown-type cascade did: that is where
 * a container type from elsewhere would put the objects a connector can reach.
 */
function collectOpaqueInnerIds(obj: ObjectDoc, ids: Set<string>): void {
	const children = (obj as { children?: unknown }).children;
	if (!Array.isArray(children)) {
		return;
	}
	for (const child of children as unknown[]) {
		if (typeof child !== "object" || child === null) {
			continue;
		}
		const childId = (child as { id?: unknown }).id;
		if (typeof childId === "string") {
			ids.add(childId);
		}
		collectOpaqueInnerIds(child as ObjectDoc, ids);
	}
}

/**
 * Looks up the document of the file an id is in, its opaque objects included.
 * The table is built once, by the first lookup: only a connector end naming an id
 * its own document lacks asks.
 *
 * @param documents - Every document of the file, in the order it lists them
 * @returns The lookup, answering with the first of `documents` holding the id, or
 *   undefined when none does
 */
const createDocumentFinder = (
	documents: readonly DocumentIndex[],
): ((id: string) => DocumentIndex | undefined) => {
	let documentById: Map<string, DocumentIndex> | null = null;
	return (id) => {
		if (documentById === null) {
			documentById = new Map();
			for (const document of documents) {
				for (const ids of [document.idToType.keys(), document.opaqueInnerIds]) {
					for (const heldId of ids) {
						if (!documentById.has(heldId)) {
							documentById.set(heldId, document);
						}
					}
				}
			}
		}
		return documentById.get(id);
	};
};

/**
 * Where an id that is not in a connector's own document sits instead, worded for
 * the message: the canvas holding it, or the file's own document.
 */
const describeOtherDocument = (holderId: string | null): string =>
	holderId === null
		? "the file's own document, outside this canvas"
		: `the canvas "${holderId}"`;

/**
 * For an owned endpoint (has an owner), validates that the reference target exists in
 * the connector's own document and is connectable.
 * A free endpoint (no owner) has nothing to validate across the document, so it returns nothing.
 * A target inside or of an opaque object passes: its type is not one this registry can judge.
 */
function validateEndpoint(
	endpoint: EndpointRef | undefined,
	path: string,
	document: DocumentIndex,
	findDocumentOf: (id: string) => DocumentIndex | undefined,
	registry: ObjectDocValidatorRegistry,
): SemanticDiagnostic[] {
	const ownerId = endpoint?.owner?.id;
	if (ownerId == null) {
		return [];
	}

	const refType = document.idToType.get(ownerId);
	if (refType == null) {
		if (document.opaqueInnerIds.has(ownerId)) {
			return [];
		}
		// Never `document` itself: it was found above not to hold the id.
		const otherDocument = findDocumentOf(ownerId);
		return [
			{
				path,
				message:
					otherDocument === undefined
						? `Endpoint owner ID "${ownerId}" does not exist.`
						: `Endpoint owner ID "${ownerId}" is in ${describeOtherDocument(otherDocument.holderId)}: a connector attaches only to objects in its own document.`,
				severity: "error",
				id: ownerId,
			},
		];
	}

	if (!registry.hasType(refType)) {
		return [];
	}

	if (!registry.isConnectable(refType)) {
		return [
			{
				path,
				message: `Endpoint owner "${ownerId}" of type "${refType}" is not connectable.`,
				severity: "error",
				id: ownerId,
			},
		];
	}

	return [];
}
