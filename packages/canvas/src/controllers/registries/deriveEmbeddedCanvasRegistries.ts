import { holdsEmbeddedDoc } from "@jiscribe/doc";

import type { CanvasRegistries } from "./CanvasRegistries";
import { createStencilRegistry } from "../ui/objects/StencilRegistry";

/**
 * The registries an opened `canvas` object's document is edited with: the canvas's
 * own, less the stencils of the types that hold a document, since an embedded document
 * holds none. Everything offering shapes looks them up here, so the shape list, the
 * bars and the drawing tools all leave them out. The object mapper is a copy: both
 * documents are converted at every edit of the opened one, and the nodes a conversion
 * reuses are kept per mapper instance.
 *
 * @param registries - The canvas's own bundle; every registry but those two is
 *   shared with it
 */
export const deriveEmbeddedCanvasRegistries = (
	registries: CanvasRegistries,
): CanvasRegistries => {
	const stencil = createStencilRegistry();
	for (const preset of registries.stencil.all()) {
		if (
			!holdsEmbeddedDoc(registries.objectMapper.getFeatures(preset.objectType))
		) {
			stencil.register(preset);
		}
	}
	return {
		...registries,
		stencil,
		objectMapper: registries.objectMapper.copy(),
	};
};
