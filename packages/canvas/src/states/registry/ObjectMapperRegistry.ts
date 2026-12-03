import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";
import { readTransformMode } from "@jiscribe/doc/model/objects/types/TransformMode";
import { holdsChildren } from "@jiscribe/doc/rules/tree/holdsChildren";

import type { ObjectMapperType } from "../objects/base/MapperTypes";
import type { ObjectState } from "../objects/base/ObjectState";

/** Whether a state carries the transform of a frame neither turned nor flipped. */
const isAtIdentityTransform = (state: ObjectState): boolean => {
	const { rotation, scaleX, scaleY } = state as ObjectState & {
		rotation?: unknown;
		scaleX?: unknown;
		scaleY?: unknown;
	};
	return rotation === 0 && scaleX === 1 && scaleY === 1;
};

type MapperEntry = {
	toState: (doc: ObjectDoc) => ObjectState;
	toDoc: (state: ObjectState) => ObjectDoc;
	features: ObjectFeatures;
};

export class ObjectMapperRegistry {
	private readonly entries = new Map<ObjectType, MapperEntry>();

	/**
	 * Registers a type's mapper, wrapped so every path to state stamps the type's
	 * descriptor on the state, refuses `childIds` on a type not declaring children,
	 * and refuses a state off rotation 0 / scale 1 from a type never turned
	 * (`transform: "identity"`). The last is a check, not a correction: holding
	 * the identity is the mapper's (mapTransformDocToState does it).
	 *
	 * @param type - The doc's `type` the mapper is looked up by
	 * @param mapper - The type's own mapper; its `toState` must return a fresh object
	 * @param features - The type's declaration, stamped by reference on every state
	 */
	register<TDoc extends ObjectDoc, TState extends ObjectState>(
		type: ObjectType,
		mapper: ObjectMapperType<TDoc, TState>,
		features: ObjectFeatures,
	): void {
		const isParentType = holdsChildren(features);
		const isIdentity = readTransformMode(features) === "identity";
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
				if (isIdentity && !isAtIdentityTransform(state)) {
					throw new Error(
						`Mapper for object type '${type}' returned a state off rotation 0 / scaleX 1 / scaleY 1, which a type declaring features.transform "identity" must hold whatever its doc says (mapTransformDocToState does)`,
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

	clear(): void {
		this.entries.clear();
	}
}

export const createObjectMapperRegistry = (): ObjectMapperRegistry =>
	new ObjectMapperRegistry();
