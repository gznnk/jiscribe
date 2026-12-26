import type { CanvasDoc } from "@jiscribe/doc";

import type { EmbeddedCanvasContentRegistries } from "./readCachedEmbeddedCanvasContent";
import {
	readCachedEmbeddedCanvasContent,
	readCachedEmbeddedCanvasState,
	writeEmbeddedCanvasStateCache,
} from "./readCachedEmbeddedCanvasContent";
import type { EmbeddedCanvasContentReader } from "../../../rendering/objects/EmbeddedCanvasContentReaderContext";
import type { CanvasState } from "../../../states/canvas/CanvasState";

/** The reader of one `<Canvas>`, and the way to spare it a document already mapped. */
export type EmbeddedCanvasContentCache = {
	readContent: EmbeddedCanvasContentReader;
	/**
	 * The whole state `readContent` draws from, for opening the document: the opened
	 * canvas then starts from the very objects its frame has drawn, so that an edit
	 * leaves every other one of them the same (see readCachedEmbeddedCanvasState).
	 */
	readState: (doc: CanvasDoc) => CanvasState;
	/**
	 * Hands in the state a document was written from, so that reading it maps
	 * nothing and gives back the same objects: what an edit made in an opened canvas
	 * left alone is then not rendered again in its frame (see
	 * writeEmbeddedCanvasStateCache).
	 */
	adoptState: (doc: CanvasDoc, state: CanvasState) => void;
};

/**
 * Builds the EmbeddedCanvasContentReader one `<Canvas>` hands its rendering layer
 * (and its font and image enumerators), and what goes with it: the functions of
 * readCachedEmbeddedCanvasContent.ts with that canvas's registries, and answers of
 * its own.
 *
 * @param registries - The canvas's own bundle, the same object for its lifetime
 */
export const createEmbeddedCanvasContentCache = (
	registries: EmbeddedCanvasContentRegistries,
): EmbeddedCanvasContentCache => {
	const cache: EmbeddedCanvasContentCache = {
		readContent: (doc) =>
			readCachedEmbeddedCanvasContent(cache, doc, registries),
		readState: (doc) => readCachedEmbeddedCanvasState(cache, doc, registries),
		adoptState: (doc, state) =>
			writeEmbeddedCanvasStateCache(cache, doc, registries, state),
	};
	return cache;
};
