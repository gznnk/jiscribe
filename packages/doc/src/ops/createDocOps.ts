import type { PolyVertex, Rect } from "@jiscribe/geometry";

import { alignObjects, distributeObjects } from "./arrange";
import { getCombinedBounds, getObjectBounds } from "./bounds";
import {
	connect,
	connectMany,
	type ConnectParams,
	getConnectedObjects,
	getConnectors,
	remapConnectPoints,
	type RemappedConnectorEnd,
	updateConnector,
	type UpdateConnectorEntry,
	updateConnectors,
	type UpdateConnectorParams,
} from "./connectors";
import {
	addObject,
	type AddObjectEntry,
	type AddObjectParams,
	addObjects,
} from "./create";
import { deleteObjects, type DeleteObjectsResult } from "./delete";
import { setExtraProps } from "./extraProps";
import {
	addObjectsToGroup,
	type AddObjectsToGroupResult,
	getGroupMembers,
	getParentGroup,
	groupObjects,
	type GroupObjectsResult,
	dissolveGroup,
	dissolveGroups,
	removeObjectsFromGroup,
	type RemoveObjectsFromGroupResult,
} from "./grouping";
import {
	type LayoutObjectsParams,
	type LayoutObjectsResult,
	layoutObjects,
} from "./layout";
import {
	type GetZOrderResult,
	getZOrder,
	reorderObjects,
	type ZOrderPlacement,
} from "./order";
import {
	resizeObject,
	resizeObjects,
	type ResizeObjectEntry,
	type ResizeObjectParams,
	setHeightMode,
	type SetHeightModeParams,
	setPosition,
	type SetPositionEntry,
	type SetPositionParams,
	setPositions,
	translateObjects,
} from "./place";
import {
	findObjects,
	getObject,
	listObjects,
	type ObjectFilter,
	type ObjectSummary,
} from "./query";
import { replaceObject } from "./replace";
import {
	setPoints,
	type SetPointsEntry,
	setPointsMany,
	setRotation,
	type SetRotationResult,
} from "./reshape";
import { type RouteConnectorsResult, routeConnectors } from "./routing";
import { setStyle, type SetStyleResult } from "./style";
import {
	setBackground,
	setMeta,
	setView,
	type SetMetaParams,
	type SetViewParams,
} from "./surface";
import {
	getText,
	setText,
	type SetTextEntry,
	setTexts,
	setInlineTextStyle,
	type SetInlineTextStyleEntry,
	setInlineTextStyles,
	type InlineTextStyleParams,
} from "./text";
import { listTypes, type ObjectTypeSummary } from "./types";
import {
	resolveCanvasOpDocument,
	resolveOpDocument,
} from "./utils/documentScope";
import { createIdAllocator } from "./utils/ids";
import type { StyleParams } from "./utils/styleFields";
import type { DocDefinitionsConfig } from "../definitions/resolveDocDefinitions";
import { resolveDocDefinitions } from "../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ViewDoc } from "../model/canvas/ViewDoc";
import type { MetaDoc } from "../model/objects/base/MetaDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { OwnedEndpointRef } from "../model/objects/types/EndpointRef";
import { createDocValidatorRegistry } from "../registries/ObjectDocValidatorRegistry";
import type {
	AlignEdge,
	DistributeAxis,
} from "../rules/geometry/arrangeDeltas";

/**
 * The whole set of programmatic edits to a CanvasDoc: building it up (`addObject` /
 * `connect`) and reworking what is already there (delete / move / resize / rotate / reshape /
 * restack / style / retext / re-route / align / group), plus reading back what is there.
 * A few ops address the document itself rather than the drawing inside it — `setBackground`
 * writes the surface the shapes are drawn on, `setView` how the document is presented, `setMeta`
 * what the document is called and is about (and, given an id, what one object is).
 * Built-in and plugin types alike are handled uniformly, following the factory / features
 * passed to `createDocOps`.
 *
 * Every editing op mutates `doc` in place and checks its arguments before it writes, so a
 * call that throws `DocOperationError` leaves the document exactly as it was. What counts as
 * a checkable argument is not only the shape the types state: a number that is not finite
 * and a style value the document could not hold are both refused here rather than left for
 * the parser, which a host holding its document in memory never reaches.
 *
 * Most ops come in a single and a batch form. The batch form is not a loop the caller could
 * write for itself: it holds the same all-or-nothing guarantee across the whole list, so a
 * bad element anywhere leaves the document untouched rather than half-edited. Which of the
 * two shapes the batch takes follows what the op does — an argument that means the same for
 * every object is given once (`setStyle`, `setRotation`), while one that differs per object
 * is given as a list of `entries` (`addObjects`, `setPositions`, `resizeObjects`).
 *
 * A file is a set of documents: its own, and the nested one each `canvas` object holds
 * (readFileDocuments). Every `doc` handed to an op is the file's own, and an op works on
 * one of its documents at a time: the one holding the ids it is given, or the one a
 * trailing `canvasId` names where an op adds to a document, writes a document's own
 * fields, or acts on a whole document when given no ids. Ids from two documents are
 * refused, having written nothing; an object's coordinates are those of the document
 * holding it, and ids are unique across the whole file. `listObjects` and `findObjects`
 * read every document.
 *
 * A page document (isPageDocument) holds a page of paragraphs instead of a drawing, and
 * its paragraphs are read, retexted, reordered and deleted as shapes are. An op that
 * places, sizes, turns, joins, groups or adds shapes, or frames the view on them, throws
 * `CanvasOnlyOperationError` there, whatever the ids it is given. A read asking for such a
 * thing answers that there is none, except `getGroupMembers`, which throws too, having no
 * group to read. `setStyle` answers that nothing took the style.
 *
 * A `get` / `list` / `find` prefix marks an op that only reads, and each one sits beside the
 * op that writes what it reads, so a write always has its counterpart in view. The naming
 * rules that make the pairs guessable are in ops/README.md.
 */
export type DocOps = {
	/**
	 * Add an object of `type`, mutating `doc` in place and returning the new id: to the
	 * file's own document, or to the nested one of the canvas `canvasId` names.
	 * Throws `DocOperationError` for a type this instance's definitions cannot create, a
	 * `canvasId` naming no canvas, or a canvas going into a canvas.
	 */
	addObject(
		doc: CanvasDoc,
		type: string,
		params: AddObjectParams,
		canvasId?: string,
	): string;
	/**
	 * Add several objects at once, in the given order, and return their new ids
	 * positionally: to the file's own document, or to the canvas `canvasId` names.
	 * Throws `DocOperationError` naming the entry at fault, having added none of them.
	 */
	addObjects(
		doc: CanvasDoc,
		entries: readonly AddObjectEntry[],
		canvasId?: string,
	): string[];
	/**
	 * Join two objects with a connector, mutating `doc` in place and returning the new id.
	 * The connector goes into the document holding its ends' objects, which have to share
	 * one; one with no object on either end goes into the file's own document, or the one
	 * of the canvas `canvasId` names, which the ends' objects have to sit in when it is
	 * given. Throws `DocOperationError` when an endpoint is missing or not connectable, the
	 * ends sit in different documents, or a label placement is given without label text.
	 */
	connect(doc: CanvasDoc, params: ConnectParams, canvasId?: string): string;
	/**
	 * Add several connectors at once and return their new ids positionally, all into one
	 * document, chosen as `connect` chooses it. Endpoints are resolved against the doc as
	 * it already is, so objects to be wired up must be added first.
	 * Throws `DocOperationError` for anything `connect` rejects, a label placement without
	 * label text included, naming the entry at fault, having added none of them.
	 */
	connectMany(
		doc: CanvasDoc,
		entries: readonly ConnectParams[],
		canvasId?: string,
	): string[];
	/**
	 * Delete objects by id, cascading to a group's children and to connectors left dangling,
	 * then dropping a group left with nothing and dissolving one left with a single member.
	 * Throws `DocOperationError` naming every id that was not found, or when one is the page
	 * of a page document, having deleted nothing.
	 */
	deleteObjects(doc: CanvasDoc, ids: readonly string[]): DeleteObjectsResult;
	/**
	 * Move one object so the box it occupies as drawn — the one `getObjectBounds` reports,
	 * rotation included — starts at the given top-left.
	 * Throws `DocOperationError` for a missing id or an object with no position of its own.
	 */
	setPosition(doc: CanvasDoc, id: string, params: SetPositionParams): void;
	/**
	 * Put each object's box, as `setPosition` reads it, at a top-left of its own, which is how
	 * a computed layout is applied; use `translateObjects` to shift a cluster without
	 * disturbing it.
	 * Throws `DocOperationError` naming the entry at fault, having moved nothing.
	 */
	setPositions(doc: CanvasDoc, entries: readonly SetPositionEntry[]): void;
	/**
	 * Shift several objects by the same delta, keeping the layout between them.
	 * Throws `DocOperationError` for a missing id or an object with no position of its own.
	 */
	translateObjects(
		doc: CanvasDoc,
		ids: readonly string[],
		deltaX: number,
		deltaY: number,
	): void;
	/**
	 * Resize one object, keeping the top-left of the box `getObjectBounds` reports for it.
	 * A shape's size is its own before its rotation, a group's that of the box it reports.
	 * Throws `DocOperationError` for a missing id, an unsizable object, or a size ≤ 0.
	 */
	resizeObject(doc: CanvasDoc, id: string, params: ResizeObjectParams): void;
	/**
	 * Give each object a size of its own, read and kept in place as `resizeObject` does. An
	 * omitted axis keeps that object's current one, and an entry naming neither leaves it
	 * as it is.
	 * Throws `DocOperationError` for a repeated or missing id, an unsizable object, or a
	 * size ≤ 0, naming the entry at fault, having resized nothing.
	 */
	resizeObjects(doc: CanvasDoc, entries: readonly ResizeObjectEntry[]): void;
	/**
	 * Switch objects between a stated height and one that follows their text, the latter
	 * being spelled as no `height` field at all. Each shape's own top edge stays where it
	 * was, turned and flipped with it, the height growing or shrinking from there.
	 * Throws `DocOperationError` for a missing id, a fixed height ≤ 0, or a type that does
	 * not lay its text out inside its box.
	 */
	setHeightMode(
		doc: CanvasDoc,
		ids: readonly string[],
		params: SetHeightModeParams,
	): void;
	/**
	 * Set styling on several objects, skipping and reporting what a type cannot hold.
	 * Throws `DocOperationError` naming every id that was not found.
	 */
	setStyle(
		doc: CanvasDoc,
		ids: readonly string[],
		style: StyleParams,
	): SetStyleResult;
	/**
	 * Set the canvas surface color, or clear it with null so the surface follows the host
	 * theme again: the file's own (of a page document, its paper's), or that of the canvas
	 * `canvasId` names. A literal CSS color, never a `var(...)`, so the file stays portable.
	 * Throws `DocOperationError` for a blank color, one the document could not hold, or a
	 * `canvasId` naming no canvas.
	 */
	setBackground(doc: CanvasDoc, color: string | null, canvasId?: string): void;
	/**
	 * Write the document's display declaration — padding around the drawing, how the view
	 * is framed on open, whether panning is walled in. Only the parts given are written,
	 * and a part given as null is dropped; the field goes away once nothing is left.
	 * Returns the declaration as it now stands (null once nothing is), which is not always
	 * what was asked for — an all-zero padding declares nothing. Given `canvasId`, the
	 * declaration of that canvas's nested document, which takes the padding alone.
	 * Throws `DocOperationError` when no part is given, a value is out of range, or an
	 * `open` / `scroll` value is given for a nested canvas.
	 */
	setView(
		doc: CanvasDoc,
		params: SetViewParams,
		canvasId?: string,
	): ViewDoc | null;
	/**
	 * Write a name and description (the `meta`) on the document itself, or on the object
	 * `params.id` names. Only the fields given are written, and one given as null or `""`
	 * is dropped; other `meta` members are kept, and the field goes away once nothing is
	 * left. Given `canvasId` and no id, the note of that canvas's nested document.
	 * Returns the note as it now stands, null once there is none.
	 * Throws `DocOperationError` when neither field is given, for a missing id, or for an
	 * id outside the canvas `canvasId` names.
	 */
	setMeta(
		doc: CanvasDoc,
		params: SetMetaParams,
		canvasId?: string,
	): MetaDoc | null;
	/**
	 * Set the properties belonging to the type itself on one object (the callout's `tail`,
	 * a paragraph's `kind`), and return the names written. One object at a time,
	 * because these names belong to a single type. A `kind` that is no list item takes the
	 * paragraph's `listLevel` with it.
	 * Throws `DocOperationError` for a missing id, a name the type does not declare, or a
	 * value the type rejects, having written nothing.
	 */
	setExtraProps(
		doc: CanvasDoc,
		id: string,
		extraProps: Readonly<Record<string, unknown>>,
	): string[];
	/**
	 * Swap one object for a whole new doc of the same id and type — what a caller that
	 * reworks a type's own structure (a plugin's AI tool rebuilding a table) writes back
	 * with. The replacement is held to what the parser keeps: the type's `validateDoc`,
	 * `meta`, and the names the type holds, an unknown one being refused rather than left
	 * for the next save to drop.
	 * Throws `DocOperationError` for a missing id, a changed id or type, a group, or a
	 * replacement those checks reject, having written nothing.
	 */
	replaceObject(doc: CanvasDoc, id: string, replacement: ObjectDoc): void;
	/**
	 * Turn several objects to the same angle, in clockwise degrees about each one's own centre,
	 * skipping and reporting in `ignoredIds` the types that cannot be turned: one without
	 * `turnAndFlip` (ObjectFeatures.transform) — a polygon, a polyline, a connector, a frame
	 * never turned. A group turns its members with it, about the group's
	 * centre, as the canvas does.
	 * Throws `DocOperationError` for an angle that is not finite, a missing id, an id
	 * inside a group also named, or a group holding, at any depth, an object of an unknown
	 * type or of a frame type never turned (the error names that object), having written nothing.
	 */
	setRotation(
		doc: CanvasDoc,
		ids: readonly string[],
		rotation: number,
	): SetRotationResult;
	/**
	 * Replace the vertices of one polygon or polyline, which moves and resizes it with them.
	 * A vertex may carry `handleIn` / `handleOut` (PolyVertex).
	 * Throws `DocOperationError` for a missing id, a type not built from vertices, vertices
	 * that are too few or not finite, or handles that are not finite.
	 */
	setPoints(doc: CanvasDoc, id: string, points: readonly PolyVertex[]): void;
	/**
	 * Replace the vertices of several poly shapes, each with its own outline.
	 * Throws `DocOperationError` naming the entry at fault, having reshaped nothing.
	 */
	setPointsMany(doc: CanvasDoc, entries: readonly SetPointsEntry[]): void;
	/**
	 * Restack objects within the parent holding them, keeping their order relative to each other.
	 * In a page document `back` is the top of the page and `front` its end.
	 * Throws `DocOperationError` naming every id that was not found.
	 */
	reorderObjects(
		doc: CanvasDoc,
		ids: readonly string[],
		placement: ZOrderPlacement,
	): void;
	/**
	 * Read where an object sits among its siblings, which is what `reorderObjects` moves.
	 * Throws `DocOperationError` when the id is not in the doc.
	 */
	getZOrder(doc: CanvasDoc, id: string): GetZOrderResult;
	/**
	 * Rewrite one object's text: a shape's body, one named slot, or a connector's label.
	 * Throws `DocOperationError` for a missing id, a type holding no text, or an unknown slot.
	 */
	setText(doc: CanvasDoc, id: string, text: string, slot?: string): void;
	/**
	 * Rewrite the text of several objects, each with its own string and slot — how a whole
	 * diagram's labels are filled in at once.
	 * Throws `DocOperationError` naming the entry at fault, having rewritten nothing.
	 */
	setTexts(doc: CanvasDoc, entries: readonly SetTextEntry[]): void;
	/**
	 * Read one object's text as plain characters, styling dropped and rows joined by newlines.
	 * Throws `DocOperationError` for a missing id, a type holding no text, or an unknown slot.
	 */
	getText(doc: CanvasDoc, id: string, slot?: string): string;
	/**
	 * Style a stretch of one object's text, named by the text it holds, leaving the
	 * rest of it as it is: its typography, and its marks (`link`, `highlight`, `code`),
	 * which `null` takes off.
	 * Throws `DocOperationError` for a missing id, a type or slot whose text is styled
	 * only as a whole, a styling a paragraph would not show, an unknown slot, a value the
	 * document could not hold, or a stretch that does not occur.
	 */
	setInlineTextStyle(
		doc: CanvasDoc,
		id: string,
		params: InlineTextStyleParams,
	): void;
	/**
	 * Style one stretch of text per entry, which is also how several stretches within one
	 * object are styled — repeat its id.
	 * Throws `DocOperationError` naming the entry at fault, having styled nothing.
	 */
	setInlineTextStyles(
		doc: CanvasDoc,
		entries: readonly SetInlineTextStyleEntry[],
	): void;
	/**
	 * Re-attach, re-route, or re-label an existing connector.
	 * Throws `DocOperationError` when the id is not a connector or a new endpoint is illegal.
	 */
	updateConnector(
		doc: CanvasDoc,
		id: string,
		params: UpdateConnectorParams,
	): void;
	/**
	 * Change several connectors, each with its own changes. Every entry is checked against
	 * the connectors as they stand, so an id may appear only once.
	 * Throws `DocOperationError` naming the entry at fault, having changed nothing.
	 */
	updateConnectors(
		doc: CanvasDoc,
		entries: readonly UpdateConnectorEntry[],
	): void;
	/**
	 * Re-point the connector ends on one object's connect points after the object moved
	 * them, every end looked up once against the id it had, and return the ends moved.
	 * Throws `DocOperationError` for a missing owner, or a value that is not a center, edge
	 * or connectPoint anchor naming an id the owner offers as `doc` now holds it, having
	 * changed nothing.
	 */
	remapConnectPoints(
		doc: CanvasDoc,
		ownerId: string,
		remap: Readonly<Record<string, OwnedEndpointRef["anchor"]>>,
	): RemappedConnectorEnd[];
	/**
	 * Read the ids of the connectors with an end on this object, in drawing order; pass one to
	 * `getObject` for the connector itself. Throws `DocOperationError` when the id is not in
	 * the doc.
	 */
	getConnectors(doc: CanvasDoc, id: string): string[];
	/**
	 * Read the ids at the far end of those connectors, deduplicated; free ends and the object
	 * itself are left out. Throws `DocOperationError` when the id is not in the doc.
	 */
	getConnectedObjects(doc: CanvasDoc, id: string): string[];
	/**
	 * Line objects up on one edge of their combined bounding box, each measured by the box it
	 * occupies as drawn; an id inside another listed id moves only with that one.
	 * Throws `DocOperationError` for a repeated id, fewer than 2 ids (also once the nested
	 * ones are set aside) or an object with no position.
	 */
	alignObjects(doc: CanvasDoc, ids: readonly string[], edge: AlignEdge): void;
	/**
	 * Spread objects along one axis with equal gaps, ordered by their leading edge and keeping
	 * the first one in place; an id inside another listed id moves only with that one.
	 * Throws `DocOperationError` for a repeated id or too few ids (2 with `spacing`, 3
	 * without; also once the nested ones are set aside).
	 */
	distributeObjects(
		doc: CanvasDoc,
		ids: readonly string[],
		axis: DistributeAxis,
		spacing?: number,
	): void;
	/**
	 * Arrange objects as a layered graph (sources above or left of their targets), re-anchoring
	 * the connectors between them to the facing sides and routing them around what lies between;
	 * a group, or a shape whose type declares `layoutContainer`, is a container its members are kept
	 * inside and that is sized around them. Omitted `ids` means
	 * every top-level object of the file's own document, or of the canvas `canvasId` names.
	 * Throws `DocOperationError` for fewer than 2 placeable objects or
	 * an object with no position.
	 */
	layoutObjects(
		doc: CanvasDoc,
		ids: readonly string[] | undefined,
		params?: LayoutObjectsParams,
		canvasId?: string,
	): LayoutObjectsResult;
	/**
	 * Redraw connectors without moving any shape: each one's ends and right-angled route
	 * are chosen to go around the other shapes, the captions below them and the container
	 * title bands, and to cross and run along one another as little as they can. Omitted
	 * `ids` means every connector of the file's own document, or of the canvas `canvasId`
	 * names; a shape, group or container shape named stands for the
	 * connectors joining what it names. Nothing follows a shape moved afterwards. Throws
	 * `DocOperationError` for a missing id.
	 */
	routeConnectors(
		doc: CanvasDoc,
		ids: readonly string[] | undefined,
		canvasId?: string,
	): RouteConnectorsResult;
	/**
	 * Wrap sibling objects in a new group and return its id, with the groups the grouping
	 * dissolved: a group whose every member is named is left holding only the new group.
	 * Throws `DocOperationError` for fewer than 2 distinct ids, a connector, or members of
	 * different parents.
	 */
	groupObjects(doc: CanvasDoc, ids: readonly string[]): GroupObjectsResult;
	/**
	 * Dissolve a group, putting its children back in its place and returning their ids.
	 * Throws `DocOperationError` when the id is not a group.
	 */
	dissolveGroup(doc: CanvasDoc, id: string): string[];
	/**
	 * Dissolve several groups and return what stands on its own afterwards — a group named
	 * in the same call is left out of that, since it is gone too.
	 * Throws `DocOperationError` naming the entry at fault, having dissolved nothing.
	 */
	dissolveGroups(doc: CanvasDoc, ids: readonly string[]): string[];
	/**
	 * Move objects already in the doc into an existing group, returning the groups they
	 * left empty and the groups they left with one member, which are dissolved. Throws
	 * `DocOperationError` for a missing id, a connector, or a move that would put the group
	 * inside itself.
	 */
	addObjectsToGroup(
		doc: CanvasDoc,
		groupId: string,
		ids: readonly string[],
	): AddObjectsToGroupResult;
	/**
	 * Take objects out of the group holding them, dropping a group left with nothing and
	 * dissolving one left with a single member.
	 * Throws `DocOperationError` for a missing id or an object outside any group.
	 */
	removeObjectsFromGroup(
		doc: CanvasDoc,
		ids: readonly string[],
	): RemoveObjectsFromGroupResult;
	/**
	 * Read the group holding an object, or null when none does: it sits at the root, or it
	 * is a paragraph of a page.
	 * Throws `DocOperationError` when the id is not in the doc.
	 */
	getParentGroup(doc: CanvasDoc, id: string): string | null;
	/**
	 * Read a group's direct children in drawing order; grandchildren belong to the group
	 * between. Throws `DocOperationError` when the id is missing or names something else.
	 */
	getGroupMembers(doc: CanvasDoc, groupId: string): string[];
	/**
	 * Read the box the given objects occupy together as drawn, each measured as
	 * `getObjectBounds` measures it, or of the whole of the file's own document when `ids`
	 * is omitted (the canvas `canvasId` names, given one); null when
	 * nothing measurable was found. Throws `DocOperationError` naming every
	 * id that was not found.
	 */
	getCombinedBounds(
		doc: CanvasDoc,
		ids?: readonly string[],
		canvasId?: string,
	): Rect | null;
	/**
	 * Read one object as it sits in the doc — the doc's own object, not a copy, carrying every
	 * field its type declares. Throws `DocOperationError` when the id is not in the doc.
	 */
	getObject(doc: CanvasDoc, id: string): Readonly<ObjectDoc>;
	/**
	 * Read the axis-aligned box one object occupies as drawn: around its frame turned by its
	 * rotation (larger than the outline for a turned ellipse), in the top-left form
	 * `setPosition` takes, rounded as the doc stores coordinates (roundDocRect); null for a type that cannot be measured.
	 * Throws `DocOperationError` when the id is not in the doc.
	 */
	getObjectBounds(doc: CanvasDoc, id: string): Rect | null;
	/**
	 * Summarize every object, group children included and flattened, in drawing order, a
	 * canvas's nested objects following it with their `canvasId`. What a
	 * caller reads instead of the whole doc when it only needs to know what is there. An object
	 * of a type this instance does not know is listed too, flagged `unknownType`.
	 */
	listObjects(doc: CanvasDoc): ObjectSummary[];
	/**
	 * The same summaries, narrowed by type, text, enclosing rect, parent group or holding
	 * canvas. Every condition given must hold. Throws `DocOperationError` when `inGroup`
	 * names no group or `inCanvas` no canvas.
	 */
	findObjects(doc: CanvasDoc, filter: ObjectFilter): ObjectSummary[];
	/**
	 * Read the object types this instance handles and what each one can do — which are
	 * creatable, which accept a connector, what text and geometry they carry. Takes no doc:
	 * it answers from the definitions the instance was built with.
	 */
	listTypes(): ObjectTypeSummary[];
};

/** The ids of entries naming one object each, for resolveOpDocument. */
const collectEntryIds = (entries: readonly { id: string }[]): string[] =>
	entries.map(({ id }) => id);

/** The objects connector ends are asked to attach to, for resolveOpDocument. */
const collectEndOwnerIds = (
	entries: readonly { sourceId?: string; targetId?: string }[],
): string[] =>
	entries.flatMap(({ sourceId, targetId }) =>
		[sourceId, targetId].filter((id) => id !== undefined),
	);

/**
 * Build a {@link DocOps}. `create` here is the factory prefix — it makes the instance, and
 * that instance covers editing just as much as building (see {@link DocOps}).
 *
 * @param config - Resolved by {@link resolveDocDefinitions}, whose preset/plugin merging and
 *   duplicate-type detection mirror createCanvasParser. Omit to handle only built-in definitions
 */
export const createDocOps = (config?: DocDefinitionsConfig): DocOps => {
	const definitions = resolveDocDefinitions(config);
	const validatorRegistry = createDocValidatorRegistry(config);
	/** The document of the file an op naming these ids works on (resolveOpDocument). */
	const scope = (
		doc: CanvasDoc,
		ids: Iterable<string>,
		canvasId?: string,
	): CanvasDoc => resolveOpDocument(doc, ids, canvasId, definitions).doc;
	/** The same for an op working by coordinates, which refuses a page document. */
	const scopeCanvas = (
		operationName: keyof DocOps,
		doc: CanvasDoc,
		ids: Iterable<string>,
		canvasId?: string,
	): CanvasDoc =>
		resolveCanvasOpDocument(operationName, doc, ids, canvasId, definitions).doc;
	return {
		addObject: (doc, type, params, canvasId) =>
			addObject(
				resolveCanvasOpDocument("addObject", doc, [], canvasId, definitions),
				type,
				params,
				definitions,
				validatorRegistry,
				createIdAllocator(doc),
			),
		addObjects: (doc, entries, canvasId) =>
			addObjects(
				resolveCanvasOpDocument("addObjects", doc, [], canvasId, definitions),
				entries,
				definitions,
				validatorRegistry,
				createIdAllocator(doc),
			),
		connect: (doc, params, canvasId) =>
			connect(
				scopeCanvas("connect", doc, collectEndOwnerIds([params]), canvasId),
				params,
				definitions,
				createIdAllocator(doc),
			),
		connectMany: (doc, entries, canvasId) =>
			connectMany(
				scopeCanvas("connectMany", doc, collectEndOwnerIds(entries), canvasId),
				entries,
				definitions,
				createIdAllocator(doc),
			),
		deleteObjects: (doc, ids) =>
			deleteObjects(scope(doc, ids), ids, definitions),
		setPosition: (doc, id, params) =>
			setPosition(
				scopeCanvas("setPosition", doc, [id]),
				id,
				params,
				definitions,
			),
		setPositions: (doc, entries) =>
			setPositions(
				scopeCanvas("setPositions", doc, collectEntryIds(entries)),
				entries,
				definitions,
			),
		translateObjects: (doc, ids, deltaX, deltaY) =>
			translateObjects(
				scopeCanvas("translateObjects", doc, ids),
				ids,
				deltaX,
				deltaY,
				definitions,
			),
		resizeObject: (doc, id, params) =>
			resizeObject(
				scopeCanvas("resizeObject", doc, [id]),
				id,
				params,
				definitions,
			),
		resizeObjects: (doc, entries) =>
			resizeObjects(
				scopeCanvas("resizeObjects", doc, collectEntryIds(entries)),
				entries,
				definitions,
			),
		setHeightMode: (doc, ids, params) =>
			setHeightMode(
				scopeCanvas("setHeightMode", doc, ids),
				ids,
				params,
				definitions,
			),
		setStyle: (doc, ids, style) =>
			setStyle(scope(doc, ids), ids, style, definitions),
		setBackground: (doc, color, canvasId) =>
			setBackground(scope(doc, [], canvasId), color),
		setView: (doc, params, canvasId) =>
			setView(
				resolveCanvasOpDocument("setView", doc, [], canvasId, definitions),
				params,
			),
		setMeta: (doc, params, canvasId) =>
			setMeta(
				scope(doc, params.id === undefined ? [] : [params.id], canvasId),
				params,
				definitions,
			),
		setExtraProps: (doc, id, extraProps) =>
			setExtraProps(scope(doc, [id]), id, extraProps, definitions),
		replaceObject: (doc, id, replacement) =>
			replaceObject(
				scope(doc, [id]),
				id,
				replacement,
				validatorRegistry,
				definitions,
			),
		setInlineTextStyle: (doc, id, params) =>
			setInlineTextStyle(scope(doc, [id]), id, params, definitions),
		setInlineTextStyles: (doc, entries) =>
			setInlineTextStyles(
				scope(doc, collectEntryIds(entries)),
				entries,
				definitions,
			),
		setRotation: (doc, ids, rotation) =>
			setRotation(
				scopeCanvas("setRotation", doc, ids),
				ids,
				rotation,
				definitions,
			),
		setPoints: (doc, id, points) =>
			setPoints(scopeCanvas("setPoints", doc, [id]), id, points, definitions),
		setPointsMany: (doc, entries) =>
			setPointsMany(
				scopeCanvas("setPointsMany", doc, collectEntryIds(entries)),
				entries,
				definitions,
			),
		reorderObjects: (doc, ids, placement) =>
			reorderObjects(scope(doc, ids), ids, placement, definitions),
		getZOrder: (doc, id) => getZOrder(scope(doc, [id]), id, definitions),
		setText: (doc, id, text, slot) =>
			setText(scope(doc, [id]), id, text, slot, definitions),
		setTexts: (doc, entries) =>
			setTexts(scope(doc, collectEntryIds(entries)), entries, definitions),
		getText: (doc, id, slot) =>
			getText(scope(doc, [id]), id, slot, definitions),
		updateConnector: (doc, id, params) =>
			updateConnector(
				scopeCanvas("updateConnector", doc, [
					id,
					...collectEndOwnerIds([params]),
				]),
				id,
				params,
				definitions,
			),
		updateConnectors: (doc, entries) =>
			updateConnectors(
				scopeCanvas("updateConnectors", doc, [
					...collectEntryIds(entries),
					...collectEndOwnerIds(entries),
				]),
				entries,
				definitions,
			),
		remapConnectPoints: (doc, ownerId, remap) =>
			remapConnectPoints(
				scopeCanvas("remapConnectPoints", doc, [ownerId]),
				ownerId,
				remap,
				definitions,
			),
		getConnectors: (doc, id) =>
			getConnectors(scope(doc, [id]), id, definitions),
		getConnectedObjects: (doc, id) =>
			getConnectedObjects(scope(doc, [id]), id, definitions),
		alignObjects: (doc, ids, edge) =>
			alignObjects(
				scopeCanvas("alignObjects", doc, ids),
				ids,
				edge,
				definitions,
			),
		distributeObjects: (doc, ids, axis, spacing) =>
			distributeObjects(
				scopeCanvas("distributeObjects", doc, ids),
				ids,
				axis,
				spacing,
				definitions,
			),
		layoutObjects: (doc, ids, params = {}, canvasId) =>
			layoutObjects(
				scopeCanvas("layoutObjects", doc, ids ?? [], canvasId),
				ids,
				params,
				definitions,
			),
		// Scoped by routeConnectors itself, which is also exported on its own.
		routeConnectors: (doc, ids, canvasId) =>
			routeConnectors(doc, ids, definitions, canvasId),
		groupObjects: (doc, ids) =>
			groupObjects(
				scopeCanvas("groupObjects", doc, ids),
				ids,
				definitions,
				createIdAllocator(doc),
			),
		dissolveGroup: (doc, id) =>
			dissolveGroup(scopeCanvas("dissolveGroup", doc, [id]), id, definitions),
		dissolveGroups: (doc, ids) =>
			dissolveGroups(scopeCanvas("dissolveGroups", doc, ids), ids, definitions),
		addObjectsToGroup: (doc, groupId, ids) =>
			addObjectsToGroup(
				scopeCanvas("addObjectsToGroup", doc, [groupId, ...ids]),
				groupId,
				ids,
				definitions,
			),
		removeObjectsFromGroup: (doc, ids) =>
			removeObjectsFromGroup(
				scopeCanvas("removeObjectsFromGroup", doc, ids),
				ids,
				definitions,
			),
		getParentGroup: (doc, id) =>
			getParentGroup(scope(doc, [id]), id, definitions),
		getGroupMembers: (doc, groupId) =>
			getGroupMembers(
				scopeCanvas("getGroupMembers", doc, [groupId]),
				groupId,
				definitions,
			),
		getCombinedBounds: (doc, ids, canvasId) =>
			getCombinedBounds(scope(doc, ids ?? [], canvasId), ids, definitions),
		getObject: (doc, id) => getObject(scope(doc, [id]), id, definitions),
		getObjectBounds: (doc, id) =>
			getObjectBounds(scope(doc, [id]), id, definitions),
		listObjects: (doc) => listObjects(doc, definitions),
		findObjects: (doc, filter) => findObjects(doc, filter, definitions),
		listTypes: () => listTypes(definitions),
	};
};
