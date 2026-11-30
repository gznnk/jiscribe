import type { OpaqueObjectDoc } from "@jiscribe/doc/model/objects/base/OpaqueObjectDoc";

/**
 * Where an opaque object sat in one parent when the document was loaded: the
 * parent, and the known objects in it that were drawn before it. A parent here
 * is a group, a flow or the root.
 */
export type OpaqueObjectLoadedPlace = {
	/** The parent holding it (a group, a flow); undefined for the root. */
	parentId: string | undefined;
	/**
	 * Ids of the objects this canvas holds in `objects` that the parent held
	 * at load, in drawing order. Shared by every place recorded in the same
	 * parent.
	 */
	knownSiblingIds: readonly string[];
	/** How many of `knownSiblingIds` were drawn before it; 0 = at the back. */
	precedingSiblingCount: number;
};

/**
 * An object the canvas holds without understanding it (see
 * {@link OpaqueObjectDoc}), kept aside from `objects` so nothing that draws,
 * hit-tests, selects or edits ever meets it, and put back in its place when the
 * state becomes a document again (`canvasToDoc`).
 */
export type OpaqueObjectPlacement = {
	/** The object exactly as the document holds it. */
	doc: OpaqueObjectDoc;
	/**
	 * Where it sat when the document was loaded, innermost parent first: its
	 * own parent, then the one holding that parent, out to the root, which is
	 * always last. Recorded all the way out because a parent can be gone by
	 * the time the state becomes a document again — `restoreOpaqueObjects` is
	 * where the choice between them is made.
	 */
	loadedPlaces: readonly OpaqueObjectLoadedPlace[];
};
