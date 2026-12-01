import type { OpaqueObjectDoc } from "@jiscribe/doc/model/objects/base/OpaqueObjectDoc";

/**
 * Where an opaque object sat in the document's root when the document was
 * loaded: the known objects there that were drawn before it. Only the root is
 * recorded, since an opaque object anywhere else is inside one held whole
 * (collectOpaqueDocs).
 */
export type OpaqueObjectLoadedPlace = {
	/**
	 * Ids of the objects this canvas holds in `objects` that the root held at
	 * load, in drawing order. Shared by every place recorded in the same load.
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
	/** Where it sat in the root when the document was loaded. */
	loadedPlace: OpaqueObjectLoadedPlace;
};
