import type { NestedCanvasContentRegistries } from "./readCachedNestedCanvasContent";
import { readCachedNestedCanvasContent } from "./readCachedNestedCanvasContent";
import type { NestedCanvasContentReader } from "../../../rendering/objects/NestedCanvasContentReaderContext";

/**
 * Builds the NestedCanvasContentReader one `<Canvas>` hands its rendering layer
 * (and its font and image enumerators): {@link readCachedNestedCanvasContent}
 * with that canvas's registries, and answers of its own.
 *
 * @param registries - The canvas's own bundle, the same object for its lifetime
 */
export const createNestedCanvasContentReader = (
	registries: NestedCanvasContentRegistries,
): NestedCanvasContentReader => {
	const reader: NestedCanvasContentReader = (doc) =>
		readCachedNestedCanvasContent(reader, doc, registries);
	return reader;
};
