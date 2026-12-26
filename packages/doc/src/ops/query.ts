import { isRect, type Rect } from "@jiscribe/geometry";

import { resolveOpDocument } from "./utils/documentScope";
import {
	requireGroup,
	requireObject,
	visitObjects,
} from "./utils/objectAccess";
import { readObjectText } from "./utils/textFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import { ImageFeatures } from "../model/objects/primitives/ImageDoc";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import { getObjectOccupiedBounds } from "../rules/geometry/objectOccupiedBounds";
import { roundDocRect } from "../rules/rounding/roundDocNumbers";
import { readChildren } from "../rules/tree/readChildren";
import { readEmbeddedDoc } from "../rules/tree/readEmbeddedDoc";
import { readFileDocuments } from "../rules/tree/readFileDocuments";

/**
 * Read one object as it sits in the document.
 *
 * The document's own object is returned rather than a copy, so a caller can read every
 * field the type declares — style, rotation, points, slots — without an op per property.
 * Nothing here checks a write, which is why the return is `Readonly`: changing what comes
 * back edits the document behind the validation the editing ops do. The readonly only
 * covers the top level, so the arrays underneath (`points`, `children`) are still the
 * document's own; treat the whole of it as read-only and edit through the ops.
 *
 * @param doc - Searched but not modified, group children included
 * @param id - Id to read; unlike a search, a miss is an error rather than a null
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The object itself, holding whatever fields its type declares
 * @throws {@link DocOperationError} when no object carries the id
 */
export const getObject = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): Readonly<ObjectDoc> => requireObject(doc, id, definitions).object;

/** What {@link listObjects} reports about one object: enough to decide, without its full doc. */
export type ObjectSummary = {
	/** The object's id. */
	id: string;
	/** Its type name, as `addObject` takes it. */
	type: string;
	/**
	 * The box it occupies as drawn, as `getObjectBounds` reports it (rotation included,
	 * rounded alike), or null for a type that cannot be measured. In the coordinates of
	 * the document holding it: an embedded canvas's own for an object with `canvasId`.
	 */
	bounds: Rect | null;
	/**
	 * The object holding it directly — a group, or another type holding children
	 * (ObjectFeatures.children) — or null when it sits at the root of its document,
	 * an embedded canvas's included (`canvasId` says which).
	 */
	parentId: string | null;
	/**
	 * The canvas whose embedded document holds it, the nearest one when canvases hold
	 * one another; absent for an object of the file's own document. A canvas object's
	 * own is the canvas it sits in, not itself.
	 */
	canvasId?: string;
	/** Its text as plain characters, or null for a type that holds none. */
	text: string | null;
	/**
	 * Present when the type is not one this instance knows. Such an object is kept in the
	 * document exactly as written (`OpaqueObjectDoc`): it can be restacked, grouped and
	 * deleted, but nothing inside it is read or edited, so `text` is null and `bounds` is
	 * read from `x` / `y` / `width` / `height` alone (no rotation applied), null unless all
	 * four are numbers.
	 */
	unknownType?: true;
};

/**
 * The box an opaque object states in the frame fields most types share, or null unless all
 * four are finite numbers with a size of at least 0 ({@link isRect}). Nothing guarantees the
 * fields mean on its type what they mean on a known one, so only the summary reports this.
 */
const readOpaqueObjectBounds = (object: ObjectRecord): Rect | null =>
	isRect(object)
		? { x: object.x, y: object.y, width: object.width, height: object.height }
		: null;

/** The box a summary reports, rounded as the doc's own coordinates are. */
const roundReportedBounds = (bounds: Rect | null): Rect | null =>
	bounds === null ? null : roundDocRect(bounds);

/** What {@link listObjects} reports about one object. */
const summarizeObject = (
	object: ObjectRecord,
	parentId: string | null,
	canvasId: string | undefined,
	definitions: DocDefinitions,
): ObjectSummary => {
	const placement = {
		parentId,
		...(canvasId === undefined ? {} : { canvasId }),
	};
	return definitions.has(object.type)
		? {
				id: object.id,
				type: object.type,
				bounds: roundReportedBounds(
					getObjectOccupiedBounds(object, definitions),
				),
				...placement,
				text: readObjectText(object, definitions),
			}
		: {
				id: object.id,
				type: object.type,
				bounds: roundReportedBounds(readOpaqueObjectBounds(object)),
				...placement,
				text: null,
				unknownType: true,
			};
};

/**
 * One summary per object, each followed straight away by what it holds: its
 * children, then the objects of the embedded document a canvas holds.
 *
 * @param canvasId - The canvas holding the document `siblings` belong to;
 *   undefined for the file's own
 */
const summarizeObjects = (
	siblings: readonly ObjectRecord[],
	parentId: string | null,
	canvasId: string | undefined,
	definitions: DocDefinitions,
): ObjectSummary[] =>
	siblings.flatMap((object) => {
		const embeddedDoc = readEmbeddedDoc(object, definitions);
		return [
			summarizeObject(object, parentId, canvasId, definitions),
			...summarizeObjects(
				readChildren(object, definitions),
				object.id,
				canvasId,
				definitions,
			),
			...(embeddedDoc === null
				? []
				: summarizeObjects(
						embeddedDoc.root as ObjectRecord[],
						null,
						object.id,
						definitions,
					)),
		];
	});

/**
 * Summarize every object in the file — what a caller reads instead of the whole doc
 * to find out what is on the canvas and where.
 *
 * The list is flat: an object's children follow the object itself rather than nesting
 * inside it, and `parentId` is what the nesting is read back from. The objects of an
 * embedded canvas's document follow the canvas the same way, each carrying its
 * `canvasId`. Nothing is truncated, a summary being smaller than the doc it stands for
 * by an order of magnitude.
 *
 * @param doc - The file's own document; searched but not modified, the embedded
 *   documents its canvases hold included
 * @param definitions - Type table `features.geometry`, `features.transform` and `features.text` are read from
 * @returns One summary per object, in drawing order: `doc.root` back to front, with each
 *   object's children, and a canvas's embedded objects, between it and its next sibling
 */
export const listObjects = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): ObjectSummary[] =>
	summarizeObjects(doc.root as ObjectRecord[], null, undefined, definitions);

/** Which objects {@link findObjects} keeps. Conditions are ANDed; an empty filter keeps everything. */
export type ObjectFilter = {
	/** Keep only these types; omitted keeps every type. */
	type?: string | readonly string[];
	/** Keep objects whose text contains this, matched case-insensitively. */
	text?: string;
	/**
	 * Keep objects whose reported box (`ObjectSummary.bounds`) sits entirely inside this
	 * rect, taken in the coordinates of one document: the one `inCanvas` names, or the
	 * file's own without it.
	 */
	within?: Rect;
	/** Keep only the direct children of this group. */
	inGroup?: string;
	/**
	 * Keep only the objects of the embedded document this canvas holds, its groups'
	 * members included. What a canvas in that document holds is a document apart, and
	 * is left out.
	 */
	inCanvas?: string;
};

/** Whether `inner` lies wholly within `outer`, edges touching included. */
const isRectWithin = (inner: Rect, outer: Rect): boolean =>
	inner.x >= outer.x &&
	inner.y >= outer.y &&
	inner.x + inner.width <= outer.x + outer.width &&
	inner.y + inner.height <= outer.y + outer.height;

/** Whether one summary satisfies every condition the filter sets. */
const matchesFilter = (
	summary: ObjectSummary,
	filter: ObjectFilter,
	types: ReadonlySet<string> | undefined,
	lowercaseText: string | undefined,
): boolean => {
	if (types !== undefined && !types.has(summary.type)) {
		return false;
	}
	if (
		lowercaseText !== undefined &&
		(summary.text === null ||
			!summary.text.toLowerCase().includes(lowercaseText))
	) {
		return false;
	}
	if (
		filter.within !== undefined &&
		(summary.bounds === null || !isRectWithin(summary.bounds, filter.within))
	) {
		return false;
	}
	// A rect is read in one document's coordinates, so `within` keeps to the file's
	// own document unless `inCanvas` names another.
	if (
		(filter.inCanvas !== undefined || filter.within !== undefined) &&
		summary.canvasId !== filter.inCanvas
	) {
		return false;
	}
	return filter.inGroup === undefined || summary.parentId === filter.inGroup;
};

/**
 * The objects matching a filter, summarized as {@link listObjects} summarizes them.
 *
 * Every condition given must hold, so naming two of them narrows rather than widens, and a
 * filter setting none is {@link listObjects} itself. An object that cannot answer a
 * condition fails it: one with no text never matches `text`, and one with no bounding box
 * (a connector, an empty group) never matches `within`.
 *
 * @param doc - Searched but not modified
 * @param filter - The conditions to meet. `within` keeps only what sits **entirely** inside
 *   the rect, edges touching included — it is containment and not intersection, so a shape
 *   straddling the edge is left out. It tests the box the summary reports, which for a
 *   turned object is the one around its turned frame, in the coordinates of the file's own
 *   document, or of the embedded one `inCanvas` names; it keeps to that document. `text` is
 *   matched as a substring, case-insensitively, against the same characters `getText`
 *   returns. `inGroup` keeps the group's direct children only, its grandchildren being
 *   children of the group between. `inCanvas` keeps the objects of that canvas's own
 *   embedded document, its groups' members included and what a canvas inside it holds
 *   left out
 * @param definitions - Type table `features.geometry`, `features.transform` and `features.text` are read from
 * @returns The matching summaries, in the drawing order {@link listObjects} lists them in;
 *   empty when nothing matches
 * @throws {@link DocOperationError} when `inGroup` names an id the file does not hold,
 *   or one that is not a group, or `inCanvas` one that is not a canvas
 */
export const findObjects = (
	doc: CanvasDoc,
	filter: ObjectFilter,
	definitions: DocDefinitions,
): ObjectSummary[] => {
	// Rejected here rather than yielding nothing: an id that names no group or canvas
	// would read back as an empty one, which hides the caller's mistake instead of
	// naming it.
	if (filter.inCanvas !== undefined) {
		resolveOpDocument(doc, [], filter.inCanvas, definitions);
	}
	if (filter.inGroup !== undefined) {
		requireGroup(
			resolveOpDocument(doc, [filter.inGroup], undefined, definitions).doc,
			filter.inGroup,
			definitions,
		);
	}
	const types =
		filter.type === undefined
			? undefined
			: new Set(typeof filter.type === "string" ? [filter.type] : filter.type);
	const lowercaseText = filter.text?.toLowerCase();
	return listObjects(doc, definitions).filter((summary) =>
		matchesFilter(summary, filter, types, lowercaseText),
	);
};

/**
 * Every image file a document names, as the `src` strings its image objects
 * carry.
 *
 * The bytes live outside the document, so this is the list a host has to be
 * able to read before the drawing is complete. The strings are passed on
 * untouched: whether one is a legal document-relative path is for whoever
 * resolves it to say (`splitDocRelativePath`).
 *
 * @param doc - The file's own document; read but not modified. Each document of the file
 *   (readFileDocuments) is visited in turn, its objects in drawing order, descending into
 *   the children of the objects holding them
 * @param definitions - Type table deciding which objects' children the walk descends into:
 *   an image inside an object whose type it does not declare as holding them is not listed
 * @returns Each distinct `src` once, in first-seen order; `[]` for a file that draws no image
 */
export const collectDocImageSources = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): string[] => {
	const sources = new Set<string>();
	for (const fileDocument of readFileDocuments(doc, definitions)) {
		visitObjects(
			fileDocument.doc.root,
			(object) => {
				if (
					object.type === ImageFeatures.type &&
					typeof object.src === "string"
				) {
					sources.add(object.src);
				}
			},
			definitions,
		);
	}
	return [...sources];
};
