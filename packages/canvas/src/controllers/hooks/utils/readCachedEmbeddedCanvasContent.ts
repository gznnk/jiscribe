import type { CanvasDoc } from "@jiscribe/doc";
import {
	readTextMeasurementGeneration,
	resolveViewPadding,
} from "@jiscribe/doc";
import { convertBoundingBoxToRect, type Rect } from "@jiscribe/geometry";

import type { EmbeddedCanvasContent } from "../../../rendering/objects/EmbeddedCanvasContentReaderContext";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { CanvasState } from "../../../states/canvas/CanvasState";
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
	/** The text measurement `state` was measured under. */
	measurementGeneration: number;
	state: CanvasState;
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

const createContent = (
	doc: CanvasDoc,
	{ objects, rootIds }: CanvasState,
	registries: VisualExtentRegistries,
): EmbeddedCanvasContent => {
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

/** The entry that still stands for `doc`, else a new one around what `mapDoc` gives. */
const readCachedEntry = (
	owner: object,
	doc: CanvasDoc,
	registries: EmbeddedCanvasContentRegistries,
	mapDoc: () => CanvasState,
): EmbeddedCanvasEntry => {
	let entryByDoc = entriesByOwner.get(owner);
	if (entryByDoc === undefined) {
		entryByDoc = new WeakMap();
		entriesByOwner.set(owner, entryByDoc);
	}
	const measurementGeneration = readTextMeasurementGeneration();
	const cached = entryByDoc.get(doc);
	if (cached?.measurementGeneration === measurementGeneration) {
		return cached;
	}
	const state = mapDoc();
	const entry: EmbeddedCanvasEntry = {
		measurementGeneration,
		state,
		content: createContent(doc, state, registries),
	};
	entryByDoc.set(doc, entry);
	return entry;
};

const readCachedMappedEntry = (
	owner: object,
	doc: CanvasDoc,
	registries: EmbeddedCanvasContentRegistries,
): EmbeddedCanvasEntry =>
	readCachedEntry(owner, doc, registries, () =>
		canvasToState(
			doc,
			registries.objectMapper,
			registries.objectContentResizer,
		),
	);

/**
 * The state an embedded document maps to with a canvas's object types: the very
 * objects {@link readCachedEmbeddedCanvasContent} draws, from the same entry and
 * standing for as long.
 *
 * @param owner - The reader asking, one per `<Canvas>`; two owners never answer for
 *   each other, so an owner always asks with the same `registries`
 * @param doc - The document, as its frame holds it
 * @param registries - The canvas's own bundle
 */
export const readCachedEmbeddedCanvasState = (
	owner: object,
	doc: CanvasDoc,
	registries: EmbeddedCanvasContentRegistries,
): CanvasState => readCachedMappedEntry(owner, doc, registries).state;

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
): EmbeddedCanvasContent =>
	readCachedMappedEntry(owner, doc, registries).content;

/**
 * Keeps the state a document was written from, so that reading the document maps
 * nothing and gives back the same objects. Ignored when an entry still stands for
 * the document.
 *
 * @param owner - The reader asking, one per `<Canvas>`; two owners never answer for
 *   each other, so an owner always asks with the same `registries`
 * @param doc - The document, as its frame holds it
 * @param registries - The canvas's own bundle
 * @param state - The document's state, measured under the current text measurement
 */
export const writeEmbeddedCanvasStateCache = (
	owner: object,
	doc: CanvasDoc,
	registries: EmbeddedCanvasContentRegistries,
	state: CanvasState,
): void => {
	readCachedEntry(owner, doc, registries, () => state);
};
