import type { EmbeddedCanvasContentRegistries } from "./readCachedEmbeddedCanvasContent";
import { readCachedEmbeddedCanvasContent } from "./readCachedEmbeddedCanvasContent";
import type { EmbeddedCanvasContentReader } from "../../../rendering/objects/EmbeddedCanvasContentReaderContext";

/**
 * Builds the EmbeddedCanvasContentReader one `<Canvas>` hands its rendering layer
 * (and its font and image enumerators): {@link readCachedEmbeddedCanvasContent}
 * with that canvas's registries, and answers of its own.
 *
 * @param registries - The canvas's own bundle, the same object for its lifetime
 */
export const createEmbeddedCanvasContentReader = (
	registries: EmbeddedCanvasContentRegistries,
): EmbeddedCanvasContentReader => {
	const reader: EmbeddedCanvasContentReader = (doc) =>
		readCachedEmbeddedCanvasContent(reader, doc, registries);
	return reader;
};
