import type { ObjectDoc } from "@jiscribe/doc";

import type { ObjectState } from "../../objects/base/ObjectState";
import type { ObjectMapperRegistry } from "../../registry/ObjectMapperRegistry";

/** A node canvasToDoc returned, with the child nodes it was built around for a parent. */
export type ConvertedNode = {
	doc: ObjectDoc;
	/** The parent's `children` as built; undefined for a leaf. */
	children: readonly ObjectDoc[] | undefined;
};

/** The nodes of the last conversion per mapper registry. Weak, so they go with the registry. */
const convertedNodesByMapper = new WeakMap<
	ObjectMapperRegistry,
	ReadonlyMap<ObjectState, ConvertedNode>
>();

const NO_NODES: ReadonlyMap<ObjectState, ConvertedNode> = new Map();

/**
 * The nodes of the last canvasToDoc call per mapper registry, by the state each
 * was built from. Only that one conversion is kept, so a history entry's states
 * pin no node once the next conversion ran; the slot itself holds those states
 * and nodes for as long as the registry lives. Two documents alive at once, each
 * converted again and again, therefore need a registry instance each
 * (ObjectMapperRegistry.copy), or every conversion finds the other's nodes.
 *
 * A node stands for the state object it was built from, so a write in place to a
 * state goes unnoticed. It is fresh while a state is never written once handed out
 * (canvasToStateReusing, CanvasTypes' DocSnapshot), `toDoc` follows
 * StateToDocMapper's contract, and a registry's mappers stay as
 * `createCanvasRegistries` registered them. A parent's node says nothing of its
 * members: the caller compares its `children`.
 *
 * @param mapper - The registry the conversion runs through, whose identity is the cache key
 * @returns The nodes, read only; empty before the first conversion
 */
export const readCachedConvertedNodes = (
	mapper: ObjectMapperRegistry,
): ReadonlyMap<ObjectState, ConvertedNode> =>
	convertedNodesByMapper.get(mapper) ?? NO_NODES;

/**
 * Keeps the nodes of a finished conversion, over the previous one's.
 *
 * @param mapper - The registry the conversion ran through
 * @param convertedNodes - Every object node of that conversion by its state; not to be written to afterwards
 */
export const writeConvertedNodesCache = (
	mapper: ObjectMapperRegistry,
	convertedNodes: ReadonlyMap<ObjectState, ConvertedNode>,
): void => {
	convertedNodesByMapper.set(mapper, convertedNodes);
};
