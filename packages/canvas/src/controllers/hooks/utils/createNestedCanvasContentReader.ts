import type { CanvasDoc } from "@jiscribe/doc";
import {
	readTextMeasurementGeneration,
	resolveViewPadding,
} from "@jiscribe/doc";
import { convertBoundingBoxToRect } from "@jiscribe/geometry";

import type {
	NestedCanvasContent,
	NestedCanvasContentReader,
} from "../../../rendering/objects/NestedCanvasContentReaderContext";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { calcScrollBounds } from "../../utils/camera/calcScrollBounds";
import type { VisualExtentRegistries } from "../../utils/extent/VisualExtentRegistries";

/**
 * Builds the NestedCanvasContentReader one `<Canvas>` hands its rendering layer
 * (and its font and image enumerators): each nested document mapped with this
 * canvas's object types, and the box its frame shows measured with this
 * canvas's registries.
 *
 * The cache belongs to the reader, so two canvases with different plugin sets
 * never answer for each other. An entry holds while its `doc` is the same object
 * and the text measurement generation it was measured under stands: a document
 * kept by reference across moves and unrelated edits is mapped once, and fonts
 * landing re-measure its auto-height boxes. A `doc` nothing refers to any more is
 * let go with its entry.
 *
 * @param registries - The canvas's own bundle; the mapper and content resizer map
 *   the document (canvasToState), the visual-extent ones measure its content
 *   (calcContentBounds)
 */
export const createNestedCanvasContentReader = (
	registries: Pick<ICanvasRegistries, "objectMapper" | "objectContentResizer"> &
		VisualExtentRegistries,
): NestedCanvasContentReader => {
	const contentByDoc = new WeakMap<
		CanvasDoc,
		{ measurementGeneration: number; content: NestedCanvasContent }
	>();
	return (doc) => {
		const measurementGeneration = readTextMeasurementGeneration();
		const cached = contentByDoc.get(doc);
		if (cached?.measurementGeneration === measurementGeneration) {
			return cached.content;
		}
		const { objects, rootIds } = canvasToState(
			doc,
			registries.objectMapper,
			registries.objectContentResizer,
		);
		// The padded content extent, which is what the scroll wall measures as well.
		const paddedContentBounds = calcScrollBounds(
			resolveViewPadding(doc.view?.padding),
			objects,
			registries,
		);
		const content: NestedCanvasContent = {
			objects,
			rootIds,
			paddedContentBox:
				paddedContentBounds === null
					? null
					: convertBoundingBoxToRect(paddedContentBounds),
		};
		contentByDoc.set(doc, { measurementGeneration, content });
		return content;
	};
};
