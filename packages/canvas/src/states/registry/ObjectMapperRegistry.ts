import type { ObjectDoc } from "@jiscribe/doc/model/objects/base/ObjectDoc";
import type { ObjectFeatures } from "@jiscribe/doc/model/objects/types/ObjectFeatures";
import type { ObjectType } from "@jiscribe/doc/model/objects/types/ObjectType";
import {
	readTransformMode,
	TURN_AND_FLIP_KEYS,
} from "@jiscribe/doc/model/objects/types/TransformMode";
import { holdsChildren } from "@jiscribe/doc/rules/tree/holdsChildren";

import type { ObjectMapperType } from "../objects/base/MapperTypes";
import type { ObjectState } from "../objects/base/ObjectState";

/** Whether a doc writes any of the fields that turn or flip a frame. */
const hasTurnOrFlip = (doc: object): boolean =>
	TURN_AND_FLIP_KEYS.some((key) => key in doc);

/** A copy of `doc` without the fields that turn or flip a frame. */
const omitTurnAndFlip = (doc: ObjectDoc): ObjectDoc => {
	const stripped: Record<string, unknown> = { ...doc };
	for (const key of TURN_AND_FLIP_KEYS) {
		delete stripped[key];
	}
	return stripped as ObjectDoc;
};

/**
 * Hold a state of a type never turned (`transform: "identity"`) at rotation 0 /
 * scale 1, assigning in place: the mapper's result is a fresh literal this owns.
 * A state already there is left as it is.
 */
const holdIdentityTransform = (state: ObjectState): void => {
	const transform = state as ObjectState & {
		rotation?: unknown;
		scaleX?: unknown;
		scaleY?: unknown;
	};
	if (transform.rotation !== 0) {
		transform.rotation = 0;
	}
	if (transform.scaleX !== 1) {
		transform.scaleX = 1;
	}
	if (transform.scaleY !== 1) {
		transform.scaleY = 1;
	}
};

type MapperEntry = {
	toState: (doc: ObjectDoc) => ObjectState;
	toDoc: (state: ObjectState) => ObjectDoc;
	features: ObjectFeatures;
};

export class ObjectMapperRegistry {
	private readonly entries = new Map<ObjectType, MapperEntry>();

	/**
	 * Registers a type's mapper, wrapped so every path to and from state holds
	 * what the type declares: the descriptor stamped on each state, no `childIds`
	 * on a type not declaring children, and for a type never turned
	 * (`transform: "identity"`) a doc read without its `rotation` / `flipX` /
	 * `flipY` — taken off before the type's own `toState` runs, so a mapper that
	 * places the frame by them reads none — a state held at rotation 0 / scale 1,
	 * and a doc written back without the three.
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
				// A doc with none of the three passes through as the same object, as
				// mapping runs for every object on load and sync.
				const srcDoc =
					isIdentity && hasTurnOrFlip(doc) ? omitTurnAndFlip(doc) : doc;
				// mapper.toState always returns a fresh literal, so this owns it and may assign
				// in place — the same contract as CanvasMapper.processObject's parentId/childIds.
				const state = mapper.toState(srcDoc as TDoc);
				// A state holding `childIds` is taken for a parent (isParentState), so only
				// a type declaring children may return one.
				if (!isParentType && "childIds" in state) {
					throw new Error(
						`Mapper for object type '${type}' returned a state with "childIds", which only a type declaring features.children may hold`,
					);
				}
				if (isIdentity) {
					holdIdentityTransform(state);
				}
				state.features = features;
				return state;
			},
			toDoc: (state) => {
				const doc = mapper.toDoc(state as TState);
				return isIdentity && hasTurnOrFlip(doc) ? omitTurnAndFlip(doc) : doc;
			},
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
