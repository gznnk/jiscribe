import type { CanvasDoc } from "@jiscribe/doc";
import {
	readTextMeasurementGeneration,
	resolveViewPadding,
} from "@jiscribe/doc";
import { convertBoundingBoxToRect } from "@jiscribe/geometry";

import type { EmbeddedCanvasContent } from "../../../rendering/objects/EmbeddedCanvasContentReaderContext";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { calcScrollBounds } from "../../utils/camera/calcScrollBounds";
import type { VisualExtentRegistries } from "../../utils/extent/VisualExtentRegistries";

/** What of a canvas's registries reading an embedded document takes. */
export type EmbeddedCanvasContentRegistries = Pick<
	ICanvasRegistries,
	"objectMapper" | "objectContentResizer"
> &
	VisualExtentRegistries;

type EmbeddedCanvasEntry = {
	/** The text measurement `content` was measured under. */
	measurementGeneration: number;
	content: EmbeddedCanvasContent;
};

/**
 * The entries by the owner that asked and then by the document. Weak on both: an
 * entry goes with its canvas, or with a document nothing refers to any more. Not by
 * the registries, which canvases without a configuration share and never let go.
 */
const entriesByOwner = new WeakMap<
	object,
	WeakMap<CanvasDoc, EmbeddedCanvasEntry>
>();

/**
 * An embedded document mapped with a canvas's object types, and the box its frame
 * shows measured with that canvas's registries.
 *
 * The last answer stands while `owner` and `doc` are the same objects and the
 * text measurement generation (readTextMeasurementGeneration) is the same: a
 * document kept by reference across moves and unrelated edits is mapped once, and
 * fonts landing re-measure its auto-height boxes. A write in place to the document
 * goes unnoticed.
 *
 * @param owner - The reader asking, one per `<Canvas>`; two owners never answer for
 *   each other, so an owner always asks with the same `registries`
 * @param doc - The document, as its frame holds it
 * @param registries - The canvas's own bundle; the
 *   mapper and content resizer map the document (canvasToState), the visual-extent
 *   ones measure its content (calcContentBounds)
 */
export const readCachedEmbeddedCanvasContent = (
	owner: object,
	doc: CanvasDoc,
	registries: EmbeddedCanvasContentRegistries,
): EmbeddedCanvasContent => {
	let entryByDoc = entriesByOwner.get(owner);
	if (entryByDoc === undefined) {
		entryByDoc = new WeakMap();
		entriesByOwner.set(owner, entryByDoc);
	}
	const measurementGeneration = readTextMeasurementGeneration();
	const cached = entryByDoc.get(doc);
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
	const content: EmbeddedCanvasContent = {
		objects,
		rootIds,
		paddedContentBox:
			paddedContentBounds === null
				? null
				: convertBoundingBoxToRect(paddedContentBounds),
	};
	entryByDoc.set(doc, { measurementGeneration, content });
	return content;
};
