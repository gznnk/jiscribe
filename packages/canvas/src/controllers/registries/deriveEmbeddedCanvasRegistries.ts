import type { CanvasRegistries } from "./CanvasRegistries";

/**
 * The registries an opened `canvas` object's document is edited with: the canvas's
 * own, with a copy of the object mapper. Both documents are converted at every edit of
 * the opened one, and the nodes a conversion reuses are kept per mapper instance.
 *
 * @param registries - The canvas's own bundle; every registry but the mapper is
 *   shared with it
 */
export const deriveEmbeddedCanvasRegistries = (
	registries: CanvasRegistries,
): CanvasRegistries => ({
	...registries,
	objectMapper: registries.objectMapper.copy(),
});
