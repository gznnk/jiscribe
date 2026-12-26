import type { ObjectDoc } from "@jiscribe/doc";

import type { ObjectState } from "../../objects/base/ObjectState";
import type { ObjectMapperRegistry } from "../../registry/ObjectMapperRegistry";

/** A node canvasToDoc returned, with the child nodes it was built around for a parent. */
export type ConvertedNode = {
	doc: ObjectDoc;
	/** The parent's `children` as built; undefined for a leaf. */
	children: readonly ObjectDoc[] | undefined;
};

/**
 * Which document of a file a conversion is of: the file's own, or the one a canvas
 * object holds. A save of an edit made in an opened canvas object converts both,
 * one after the other.
 */
export type ConvertedDocumentKind = "file" | "embedded";

/** The nodes of the last conversion of each kind per mapper registry. Weak, so they go with the registry. */
const convertedNodesByKind: Record<
	ConvertedDocumentKind,
	WeakMap<ObjectMapperRegistry, ReadonlyMap<ObjectState, ConvertedNode>>
> = {
	file: new WeakMap(),
	embedded: new WeakMap(),
};

const NO_NODES: ReadonlyMap<ObjectState, ConvertedNode> = new Map();

/**
 * The nodes of the last canvasToDoc call per kind of document and mapper registry,
 * by the state each was built from. Only that one conversion is kept, so a history
 * entry's states pin no node once the next conversion of its kind ran; the slot
 * itself holds those states and nodes for as long as the registry lives.
 *
 * A node stands for the state object it was built from, so a write in place to a
 * state goes unnoticed. It is fresh while a state is never written once handed out
 * (canvasToStateReusing, CanvasTypes' DocSnapshot), `toDoc` follows
 * StateToDocMapper's contract, and a registry's mappers stay as
 * `createCanvasRegistries` registered them. A parent's node says nothing of its
 * members: the caller compares its `children`.
 *
 * @param mapper - The registry the conversion runs through, whose identity is a cache key
 * @param kind - Which document of the file is converted, the other cache key
 * @returns The nodes, read only; empty before the first conversion of that kind
 */
export const readCachedConvertedNodes = (
	mapper: ObjectMapperRegistry,
	kind: ConvertedDocumentKind,
): ReadonlyMap<ObjectState, ConvertedNode> =>
	convertedNodesByKind[kind].get(mapper) ?? NO_NODES;

/**
 * Keeps the nodes of a finished conversion, over the previous one's of its kind.
 *
 * @param mapper - The registry the conversion ran through
 * @param kind - Which document of the file was converted
 * @param convertedNodes - Every object node of that conversion by its state; not to be written to afterwards
 */
export const writeConvertedNodesCache = (
	mapper: ObjectMapperRegistry,
	kind: ConvertedDocumentKind,
	convertedNodes: ReadonlyMap<ObjectState, ConvertedNode>,
): void => {
	convertedNodesByKind[kind].set(mapper, convertedNodes);
};
