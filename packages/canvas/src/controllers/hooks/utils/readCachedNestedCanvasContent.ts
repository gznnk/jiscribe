import type { CanvasDoc } from "@jiscribe/doc";
import {
	readTextMeasurementGeneration,
	resolveViewPadding,
} from "@jiscribe/doc";
import { convertBoundingBoxToRect, type Rect } from "@jiscribe/geometry";

import type { NestedCanvasContent } from "../../../rendering/objects/NestedCanvasContentReaderContext";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { CanvasState } from "../../../states/canvas/CanvasState";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { calcScrollBounds } from "../../utils/camera/calcScrollBounds";
import type { VisualExtentRegistries } from "../../utils/extent/VisualExtentRegistries";

/** What of a canvas's registries reading a nested document takes. */
export type NestedCanvasContentRegistries = Pick<
	ICanvasRegistries,
	"objectMapper" | "objectContentResizer"
> &
	VisualExtentRegistries;

type NestedCanvasEntry = {
	/** The text measurement `state` was measured under. */
	measurementGeneration: number;
	state: CanvasState;
	content: NestedCanvasContent;
};

/**
 * The entries by the bundle that read the document and then by the document, so
 * two canvases with different plugin sets never answer for each other. Weak on
 * both: a document nothing refers to any more is let go with its entry.
 */
const entriesByRegistries = new WeakMap<
	NestedCanvasContentRegistries,
	WeakMap<CanvasDoc, NestedCanvasEntry>
>();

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

/** The entry that still stands for `doc`, else a new one around what `mapDoc` gives. */
const readCachedEntry = (
	doc: CanvasDoc,
	registries: NestedCanvasContentRegistries,
	mapDoc: () => CanvasState,
): NestedCanvasEntry => {
	let entryByDoc = entriesByRegistries.get(registries);
	if (entryByDoc === undefined) {
		entryByDoc = new WeakMap();
		entriesByRegistries.set(registries, entryByDoc);
	}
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

const readCachedMappedEntry = (
	doc: CanvasDoc,
	registries: NestedCanvasContentRegistries,
): NestedCanvasEntry =>
	readCachedEntry(doc, registries, () =>
		canvasToState(
			doc,
			registries.objectMapper,
			registries.objectContentResizer,
		),
	);

/**
 * The state a nested document maps to with a canvas's object types: the very
 * objects {@link readCachedNestedCanvasContent} draws, from the same entry and
 * standing for as long.
 *
 * @param doc - The document, as its frame holds it
 * @param registries - The canvas's own bundle, whose identity is a cache key
 */
export const readCachedNestedCanvasState = (
	doc: CanvasDoc,
	registries: NestedCanvasContentRegistries,
): CanvasState => readCachedMappedEntry(doc, registries).state;

/**
 * A nested document mapped with a canvas's object types, and the box its frame
 * shows measured with that canvas's registries.
 *
 * The last answer stands while `registries` and `doc` are the same objects and the
 * text measurement generation (readTextMeasurementGeneration) is the same: a
 * document kept by reference across moves and unrelated edits is mapped once, and
 * fonts landing re-measure its auto-height boxes. A write in place to the document
 * goes unnoticed.
 *
 * @param doc - The document, as its frame holds it
 * @param registries - The canvas's own bundle, whose identity is a cache key; the
 *   mapper and content resizer map the document (canvasToState), the visual-extent
 *   ones measure its content (calcContentBounds)
 */
export const readCachedNestedCanvasContent = (
	doc: CanvasDoc,
	registries: NestedCanvasContentRegistries,
): NestedCanvasContent => readCachedMappedEntry(doc, registries).content;

/**
 * Keeps the state a document was written from, so that reading the document maps
 * nothing and gives back the same objects. Ignored when an entry still stands for
 * the document.
 *
 * @param doc - The document, as its frame holds it
 * @param registries - The canvas's own bundle, whose identity is a cache key
 * @param state - The document's state, measured under the current text measurement
 */
export const writeNestedCanvasStateCache = (
	doc: CanvasDoc,
	registries: NestedCanvasContentRegistries,
	state: CanvasState,
): void => {
	readCachedEntry(doc, registries, () => state);
};
