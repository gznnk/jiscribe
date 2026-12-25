import type { CanvasDoc } from "@jiscribe/doc";

import type { NestedCanvasContentRegistries } from "./readCachedNestedCanvasContent";
import {
	readCachedNestedCanvasContent,
	readCachedNestedCanvasState,
	writeNestedCanvasStateCache,
} from "./readCachedNestedCanvasContent";
import type { NestedCanvasContentReader } from "../../../rendering/objects/NestedCanvasContentReaderContext";
import type { CanvasState } from "../../../states/canvas/CanvasState";

/** The reader of one `CanvasFile`, and the way to spare it a document already mapped. */
export type NestedCanvasContentCache = {
	readContent: NestedCanvasContentReader;
	/**
	 * The whole state `readContent` draws from, for opening the document: the opened
	 * canvas then starts from the very objects its frame has drawn, so that an edit
	 * leaves every other one of them the same (see readCachedNestedCanvasState).
	 */
	readState: (doc: CanvasDoc) => CanvasState;
	/**
	 * Hands in the state a document was written from, so that reading it maps
	 * nothing and gives back the same objects: what an edit made in an opened canvas
	 * left alone is then not rendered again in its frame (see
	 * writeNestedCanvasStateCache).
	 */
	adoptState: (doc: CanvasDoc, state: CanvasState) => void;
};

/**
 * Builds the NestedCanvasContentReader one `CanvasFile` hands its rendering layer
 * (and its font and image enumerators), and what goes with it: the functions of
 * readCachedNestedCanvasContent.ts with that canvas's registries, and answers of
 * its own.
 *
 * @param registries - The canvas's own bundle, the same object for its lifetime
 */
export const createNestedCanvasContentCache = (
	registries: NestedCanvasContentRegistries,
): NestedCanvasContentCache => {
	const cache: NestedCanvasContentCache = {
		readContent: (doc) => readCachedNestedCanvasContent(cache, doc, registries),
		readState: (doc) => readCachedNestedCanvasState(cache, doc, registries),
		adoptState: (doc, state) =>
			writeNestedCanvasStateCache(cache, doc, registries, state),
	};
	return cache;
};
