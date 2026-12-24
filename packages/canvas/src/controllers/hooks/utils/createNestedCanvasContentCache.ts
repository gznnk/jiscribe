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
import type { CanvasState } from "../../../states/canvas/CanvasState";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { calcScrollBounds } from "../../utils/camera/calcScrollBounds";
import type { VisualExtentRegistries } from "../../utils/extent/VisualExtentRegistries";

/** The reader of one `<Canvas>`, and the way to spare it a document already mapped. */
export type NestedCanvasContentCache = {
	readContent: NestedCanvasContentReader;
	/**
	 * Hands in the objects a document was written from, so that reading it maps
	 * nothing and gives back the same objects: an edit made in an opened canvas then
	 * re-renders, in the frame under it, only what it changed. Ignored when the
	 * document has been read already.
	 *
	 * @param doc - The document, as its frame holds it
	 * @param mappedContent - Its state, measured under the current text measurement
	 */
	adoptMappedContent: (
		doc: CanvasDoc,
		mappedContent: Pick<CanvasState, "objects" | "rootIds">,
	) => void;
};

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
export const createNestedCanvasContentCache = (
	registries: Pick<ICanvasRegistries, "objectMapper" | "objectContentResizer"> &
		VisualExtentRegistries,
): NestedCanvasContentCache => {
	const contentByDoc = new WeakMap<
		CanvasDoc,
		{ measurementGeneration: number; content: NestedCanvasContent }
	>();
	const readContent = (
		doc: CanvasDoc,
		mapDoc: () => Pick<CanvasState, "objects" | "rootIds">,
	): NestedCanvasContent => {
		const measurementGeneration = readTextMeasurementGeneration();
		const cached = contentByDoc.get(doc);
		if (cached?.measurementGeneration === measurementGeneration) {
			return cached.content;
		}
		const { objects, rootIds } = mapDoc();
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
	return {
		readContent: (doc) =>
			readContent(doc, () =>
				canvasToState(
					doc,
					registries.objectMapper,
					registries.objectContentResizer,
				),
			),
		adoptMappedContent: (doc, mappedContent) => {
			readContent(doc, () => mappedContent);
		},
	};
};
