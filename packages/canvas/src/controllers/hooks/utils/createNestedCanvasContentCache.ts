import type { CanvasDoc } from "@jiscribe/doc";

import type { NestedCanvasContentRegistries } from "./readCachedNestedCanvasContent";
import {
	readCachedNestedCanvasContent,
	readCachedNestedCanvasState,
	writeNestedCanvasStateCache,
} from "./readCachedNestedCanvasContent";
import type { NestedCanvasContentReader } from "../../../rendering/objects/NestedCanvasContentReaderContext";
import type { CanvasState } from "../../../states/canvas/CanvasState";

/** The reader of one `<Canvas>`, and the way to spare it a document already mapped. */
export type NestedCanvasContentCache = {
	readContent: NestedCanvasContentReader;
	/**
	 * The whole state `readContent` draws from, for opening the document: the opened
	 * canvas then starts from the very objects its frame has drawn, so that an edit
	 * leaves every other one of them the same.
	 *
	 * @param doc - The document, as its frame holds it
	 */
	readState: (doc: CanvasDoc) => CanvasState;
	/**
	 * Hands in the state a document was written from, so that reading it maps
	 * nothing and gives back the same objects: what an edit made in an opened canvas
	 * left alone is then not rendered again in its frame. Ignored when the document
	 * has been read already.
	 *
	 * @param doc - The document, as its frame holds it
	 * @param state - Its state, measured under the current text measurement
	 */
	adoptState: (doc: CanvasDoc, state: CanvasState) => void;
};

/**
 * Builds the NestedCanvasContentReader one `<Canvas>` hands its rendering layer
 * (and its font and image enumerators), and what goes with it: the functions of
 * readCachedNestedCanvasContent.ts with that canvas's registries.
 *
 * @param registries - The canvas's own bundle, the same object for its lifetime
 */
export const createNestedCanvasContentCache = (
	registries: NestedCanvasContentRegistries,
): NestedCanvasContentCache => ({
	readContent: (doc) => readCachedNestedCanvasContent(doc, registries),
	readState: (doc) => readCachedNestedCanvasState(doc, registries),
	adoptState: (doc, state) =>
		writeNestedCanvasStateCache(doc, registries, state),
});
