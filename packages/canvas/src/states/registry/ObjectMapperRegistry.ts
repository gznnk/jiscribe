import type { ObjectDoc, ObjectFeatures, ObjectType } from "@jiscribe/doc";
import { holdsChildren } from "@jiscribe/doc";

import type { ObjectMapperType } from "../objects/base/MapperTypes";
import type { ObjectState } from "../objects/base/ObjectState";

type MapperEntry = {
	toState: (doc: ObjectDoc) => ObjectState;
	toDoc: (state: ObjectState) => ObjectDoc;
	features: ObjectFeatures;
};

export class ObjectMapperRegistry {
	private readonly entries = new Map<ObjectType, MapperEntry>();

	register<TDoc extends ObjectDoc, TState extends ObjectState>(
		type: ObjectType,
		mapper: ObjectMapperType<TDoc, TState>,
		features: ObjectFeatures,
	): void {
		const isParentType = holdsChildren(features);
		this.entries.set(type, {
			// Stamp the type's declaration descriptor onto every state (as a shared
			// reference, never a copy) so consumers can read per-type specs from the
			// object without a registry lookup — works for custom types too (#165).
			toState: (doc) => {
				// mapper.toState always returns a fresh literal, so this owns it and may assign
				// in place — the same contract as CanvasMapper.processObject's parentId/childIds.
				const state = mapper.toState(doc as TDoc);
				// A state holding `childIds` is taken for a parent (isParentState), so only
				// a type declaring children may return one.
				if (!isParentType && "childIds" in state) {
					throw new Error(
						`Mapper for object type '${type}' returned a state with "childIds", which only a type declaring features.children may hold`,
					);
				}
				state.features = features;
				return state;
			},
			toDoc: (state) => mapper.toDoc(state as TState),
			features,
		});
	}

	toState(doc: ObjectDoc): ObjectState {
		const entry = this.entries.get(doc.type);
		if (!entry) {
			throw new Error(`Mapper for object type '${doc.type}' not found.`);
		}
		return entry.toState(doc);
	}

	toDoc(state: ObjectState): ObjectDoc {
		const entry = this.entries.get(state.type);
		if (!entry) {
			throw new Error(`Mapper for object type '${state.type}' not found.`);
		}
		return entry.toDoc(state);
	}

	/**
	 * Returns whether a type is registered here at all. A type that is not has no
	 * mapper, so `toState` / `toDoc` would throw on it and the canvas holds it
	 * aside as an opaque object instead (see OpaqueObjectPlacement).
	 */
	hasType(type: ObjectType): boolean {
		return this.entries.has(type);
	}

	/** The type's descriptor, for reading what it can do; ask {@link hasType} whether it is registered at all. */
	getFeatures(type: ObjectType): ObjectFeatures | undefined {
		return this.entries.get(type)?.features;
	}

	/**
	 * Returns another registry holding the same types, mapped by the very same
	 * functions and with the same features. Its identity is what sets it apart: the
	 * nodes canvasToDoc reuses are kept per registry instance (readCachedConvertedNodes).
	 * A type registered on either afterwards is not known to the other.
	 */
	copy(): ObjectMapperRegistry {
		const copiedRegistry = new ObjectMapperRegistry();
		for (const [type, entry] of this.entries) {
			copiedRegistry.entries.set(type, entry);
		}
		return copiedRegistry;
	}

	clear(): void {
		this.entries.clear();
	}
}

export const createObjectMapperRegistry = (): ObjectMapperRegistry =>
	new ObjectMapperRegistry();
