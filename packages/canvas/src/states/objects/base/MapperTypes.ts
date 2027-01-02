import type { ObjectDoc } from "@jiscribe/doc";

import type { ObjectState } from "./ObjectState";

/**
 * Function type that converts ObjectDoc to ObjectState.
 */
export type DocToStateMapper<
	TDoc extends ObjectDoc = ObjectDoc,
	TState extends ObjectState = ObjectState,
> = (doc: TDoc) => TState;

/**
 * Function type that converts ObjectState to ObjectDoc.
 *
 * The result must depend on the state argument alone: no other object, no
 * registry or setting read at call time, no clock. The canvas keeps the node
 * returned and may hand it out again for the same state in a later conversion
 * (`canvasToDoc`), so the node may be shared between documents and is never
 * written to once returned.
 */
export type StateToDocMapper<
	TState extends ObjectState = ObjectState,
	TDoc extends ObjectDoc = ObjectDoc,
> = (state: TState) => TDoc;

/**
 * Bidirectional mapper for converting between ObjectDoc and ObjectState.
 */
export type ObjectMapperType<
	TDoc extends ObjectDoc = ObjectDoc,
	TState extends ObjectState = ObjectState,
> = {
	toState: DocToStateMapper<TDoc, TState>;
	/** Must read only its state, and its result is kept and shared (see {@link StateToDocMapper}). */
	toDoc: StateToDocMapper<TState, TDoc>;
};
