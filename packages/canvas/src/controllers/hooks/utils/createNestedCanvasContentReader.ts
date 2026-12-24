import type { NestedCanvasContentRegistries } from "./readCachedNestedCanvasContent";
import { readCachedNestedCanvasContent } from "./readCachedNestedCanvasContent";
import type { NestedCanvasContentReader } from "../../../rendering/objects/NestedCanvasContentReaderContext";

/**
 * Builds the NestedCanvasContentReader one `<Canvas>` hands its rendering layer
 * (and its font and image enumerators): {@link readCachedNestedCanvasContent}
 * with that canvas's registries.
 *
 * @param registries - The canvas's own bundle, the same object for its lifetime
 */
export const createNestedCanvasContentReader =
	(registries: NestedCanvasContentRegistries): NestedCanvasContentReader =>
	(doc) =>
		readCachedNestedCanvasContent(doc, registries);
