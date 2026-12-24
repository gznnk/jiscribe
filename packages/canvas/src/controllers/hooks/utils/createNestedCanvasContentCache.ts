import type { CanvasDoc } from "@jiscribe/doc";
import {
	readTextMeasurementGeneration,
	resolveViewPadding,
} from "@jiscribe/doc";
import { convertBoundingBoxToRect, type Rect } from "@jiscribe/geometry";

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

type NestedCanvasEntry = {
	/** The text measurement `state` was measured under. */
	measurementGeneration: number;
	state: CanvasState;
	content: NestedCanvasContent;
};

const createContent = (
	doc: CanvasDoc,
	{ objects, rootIds }: CanvasState,
	registries: VisualExtentRegistries,
): NestedCanvasContent => {
	let measuredBox: { box: Rect | null } | null = null;
	return {
		objects,
		rootIds,
		// Measured when first asked for: the enumerators of fonts and images read a
		// document that no frame may ever draw.
		get paddedContentBox() {
			if (measuredBox === null) {
				// The padded content extent, which is what the scroll wall measures as well.
				const bounds = calcScrollBounds(
					resolveViewPadding(doc.view?.padding),
					objects,
					registries,
				);
				measuredBox = {
					box: bounds === null ? null : convertBoundingBoxToRect(bounds),
				};
			}
			return measuredBox.box;
		},
	};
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
	const entryByDoc = new WeakMap<CanvasDoc, NestedCanvasEntry>();
	const readEntry = (
		doc: CanvasDoc,
		mapDoc: () => CanvasState,
	): NestedCanvasEntry => {
		const measurementGeneration = readTextMeasurementGeneration();
		const cached = entryByDoc.get(doc);
		if (cached?.measurementGeneration === measurementGeneration) {
			return cached;
		}
		const state = mapDoc();
		const entry: NestedCanvasEntry = {
			measurementGeneration,
			state,
			content: createContent(doc, state, registries),
		};
		entryByDoc.set(doc, entry);
		return entry;
	};
	const readMappedEntry = (doc: CanvasDoc): NestedCanvasEntry =>
		readEntry(doc, () =>
			canvasToState(
				doc,
				registries.objectMapper,
				registries.objectContentResizer,
			),
		);
	return {
		readContent: (doc) => readMappedEntry(doc).content,
		readState: (doc) => readMappedEntry(doc).state,
		adoptState: (doc, state) => {
			readEntry(doc, () => state);
		},
	};
};
