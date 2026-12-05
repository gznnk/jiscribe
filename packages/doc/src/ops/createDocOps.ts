import type { Point, Rect } from "@jiscribe/geometry";

import {
	type AlignEdge,
	alignObjects,
	type DistributeAxis,
	distributeObjects,
} from "./arrange";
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
import { placeInFigure, removeFromFigure } from "./figure";
import {
	type FlowChildSummary,
	getFlowOutline,
	placeInFlow,
	removeFromFlow,
} from "./flow";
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
import type { StyleParams } from "./utils/styleFields";
import type { DocDefinitionsConfig } from "../definitions/resolveDocDefinitions";
import { resolveDocDefinitions } from "../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ViewDoc } from "../model/canvas/ViewDoc";
import type { MetaDoc } from "../model/objects/base/MetaDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { OwnedEndpointRef } from "../model/objects/types/EndpointRef";
import { createDocValidatorRegistry } from "../registries/ObjectDocValidatorRegistry";
import { layoutFlows } from "../rules/flow/layoutFlows";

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
 * A `get` / `list` / `find` prefix marks an op that only reads, and each one sits beside the
 * op that writes what it reads, so a write always has its counterpart in view. The naming
 * rules that make the pairs guessable are in ops/README.md.
 */
export type DocOps = {
	/**
	 * Add an object of `type`, mutating `doc` in place and returning the new id.
	 * Throws `DocOperationError` for a type this instance's definitions cannot create.
	 */
	addObject(doc: CanvasDoc, type: string, params: AddObjectParams): string;
	/**
	 * Add several objects at once, in the given order, and return their new ids positionally.
	 * Throws `DocOperationError` naming the entry at fault, having added none of them.
	 */
	addObjects(doc: CanvasDoc, entries: readonly AddObjectEntry[]): string[];
	/**
	 * Join two objects with a connector, mutating `doc` in place and returning the new id.
	 * Throws `DocOperationError` when an endpoint is missing or not connectable, or when a
	 * label placement is given without label text.
	 */
	connect(doc: CanvasDoc, params: ConnectParams): string;
	/**
	 * Add several connectors at once and return their new ids positionally. Endpoints are
	 * resolved against the doc as it already is, so objects to be wired up must be added first.
	 * Throws `DocOperationError` for anything `connect` rejects, a label placement without
	 * label text included, naming the entry at fault, having added none of them.
	 */
	connectMany(doc: CanvasDoc, entries: readonly ConnectParams[]): string[];
	/**
	 * Delete objects by id, cascading to a group's children and to connectors left dangling,
	 * then dropping a group left with nothing and dissolving one left with a single member.
	 * Throws `DocOperationError` naming every id that was not found.
	 */
	deleteObjects(doc: CanvasDoc, ids: readonly string[]): DeleteObjectsResult;
	/**
	 * Move one object so its bounding box starts at the given top-left.
	 * Throws `DocOperationError` for a missing id or an object with no position of its own.
	 */
	setPosition(doc: CanvasDoc, id: string, params: SetPositionParams): void;
	/**
	 * Put each object at its own top-left, which is how a computed layout is applied; use
	 * `translateObjects` to shift a cluster without disturbing it.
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
	 * Resize one object around its bounding box's top-left corner; a flow takes a width
	 * alone, its children keeping their sizes.
	 * Throws `DocOperationError` for a missing id, an unsizable object (a text a flow
	 * holds among them), a size ≤ 0, or a flow's height.
	 */
	resizeObject(doc: CanvasDoc, id: string, params: ResizeObjectParams): void;
	/**
	 * Give each object a size of its own, around its own top-left corner. An omitted axis
	 * keeps that object's current one, and an entry naming neither leaves it as it is.
	 * Throws `DocOperationError` for a repeated or missing id, an unsizable object, a
	 * size ≤ 0, or a flow's height, naming the entry at fault, having resized nothing.
	 */
	resizeObjects(doc: CanvasDoc, entries: readonly ResizeObjectEntry[]): void;
	/**
	 * Switch objects between a stated height and one that follows their text, the latter
	 * being spelled as no `height` field at all.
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
	 * theme again. A literal CSS color, never a `var(...)`, so the file stays portable.
	 * Throws `DocOperationError` for a blank color.
	 */
	setBackground(doc: CanvasDoc, color: string | null): void;
	/**
	 * Write the document's display declaration — padding around the drawing, how the view
	 * is framed on open, whether panning is walled in. Only the parts given are written,
	 * and a part given as null is dropped; the field goes away once nothing is left.
	 * Returns the declaration as it now stands (null once nothing is), which is not always
	 * what was asked for — an all-zero padding declares nothing.
	 * Throws `DocOperationError` when no part is given, or a value is out of range.
	 */
	setView(doc: CanvasDoc, params: SetViewParams): ViewDoc | null;
	/**
	 * Write a name and description (the `meta`) on the document itself, or on the object
	 * `params.id` names. Only the fields given are written, and one given as null or `""`
	 * is dropped; other `meta` members are kept, and the field goes away once nothing is
	 * left. Returns the note as it now stands, null once there is none.
	 * Throws `DocOperationError` when neither field is given, or for a missing id.
	 */
	setMeta(doc: CanvasDoc, params: SetMetaParams): MetaDoc | null;
	/**
	 * Set the properties belonging to the type itself on one object (the callout's `tail`,
	 * the container's `headerHeight`), and return the names written. One object at a time,
	 * because these names belong to a single type.
	 * Throws `DocOperationError` for a missing id, a name the type does not declare, a name
	 * a flow decides for the object (a flow's `height`, a text child's `width` /
	 * `textLayout`), or a value the type rejects, having written nothing.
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
	 * Throws `DocOperationError` for a missing id, a changed id or type, a group, a change to
	 * a field a flow decides for the object (its place in the flow), or a replacement those
	 * checks reject, having written nothing.
	 */
	replaceObject(doc: CanvasDoc, id: string, replacement: ObjectDoc): void;
	/**
	 * Turn several objects to the same angle, in clockwise degrees about each one's own centre,
	 * skipping and reporting in `ignoredIds` the types that cannot be turned: one without
	 * `turnAndFlip` (ObjectFeatures.transform) — a polygon, a polyline, a connector, a frame
	 * never turned such as the table or the flow. A group turns its members with it, about
	 * the group's centre, as the canvas does.
	 * Throws `DocOperationError` for an angle that is not finite, a missing id, an id
	 * inside a group also named, a group holding, at any depth, an object of an unknown
	 * type or of a frame type never turned (the error names that object), or a text a
	 * flow holds, having written nothing.
	 */
	setRotation(
		doc: CanvasDoc,
		ids: readonly string[],
		rotation: number,
	): SetRotationResult;
	/**
	 * Replace the vertices of one polygon or polyline, which moves and resizes it with them.
	 * Throws `DocOperationError` for a missing id, a type not built from vertices, or vertices
	 * that are too few or not finite.
	 */
	setPoints(doc: CanvasDoc, id: string, points: readonly Point[]): void;
	/**
	 * Replace the vertices of several poly shapes, each with its own outline.
	 * Throws `DocOperationError` naming the entry at fault, having reshaped nothing.
	 */
	setPointsMany(doc: CanvasDoc, entries: readonly SetPointsEntry[]): void;
	/**
	 * Restack objects within the parent holding them, keeping their order relative to each other.
	 * Throws `DocOperationError` naming every id that was not found, and
	 * `FlowOrderKeptError` naming every id a flow holds directly (placeInFlow reorders
	 * those).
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
	 * rest of it as it is.
	 * Throws `DocOperationError` for a missing id, a type or slot whose text is styled
	 * only as a whole, an unknown slot, or a stretch that does not occur.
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
	 * Line objects up on one edge of their combined bounding box.
	 * Throws `DocOperationError` for fewer than 2 ids, an object with no position, or one a
	 * flow holds directly; what a figure holds aligns as anywhere.
	 */
	alignObjects(doc: CanvasDoc, ids: readonly string[], edge: AlignEdge): void;
	/**
	 * Spread objects along one axis with equal gaps, keeping the first one in place.
	 * Throws `DocOperationError` for too few ids (2 with `spacing`, 3 without), or one a
	 * flow holds directly; what a figure holds is spread as anywhere.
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
	 * inside and that is sized around them; a flow at the top level is one box, and what a
	 * figure holds is laid out as anywhere. Omitted `ids` means every top-level object.
	 * Throws `DocOperationError` for fewer than 2 placeable objects, an object with no
	 * position, or a flow's own text or figure.
	 */
	layoutObjects(
		doc: CanvasDoc,
		ids: readonly string[] | undefined,
		params?: LayoutObjectsParams,
	): LayoutObjectsResult;
	/**
	 * Redraw connectors without moving any shape: each one's ends and right-angled route
	 * are chosen to go around the other shapes, the captions below them and the container
	 * title bands, and to cross and run along one another as little as they can. Omitted
	 * `ids` means every connector; a shape, group or container shape named stands for the
	 * connectors joining what it names. A flow and a figure are routed through like a group,
	 * what a figure holds being shapes as anywhere; a connector ending on a flow's own text
	 * is kept. Nothing follows a shape moved afterwards. Throws `DocOperationError` for a
	 * missing id or a flow's own text or figure.
	 */
	routeConnectors(
		doc: CanvasDoc,
		ids: readonly string[] | undefined,
	): RouteConnectorsResult;
	/**
	 * Wrap sibling objects in a new group and return its id, with the groups the grouping
	 * dissolved: a group whose every member is named is left holding only the new group.
	 * Throws `DocOperationError` for fewer than 2 distinct ids, a connector, a flow, or
	 * members of different parents, and `FlowOrderKeptError` for a flow's direct child;
	 * what a figure holds groups as anywhere else.
	 */
	groupObjects(doc: CanvasDoc, ids: readonly string[]): GroupObjectsResult;
	/**
	 * Dissolve a group, putting its children back in its place and returning their ids.
	 * Throws `DocOperationError` when the id is not a group; a group inside a figure
	 * dissolves as anywhere.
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
	 * left empty and the groups they left with one member, which are dissolved. The group
	 * may sit in a figure. Throws `DocOperationError` for a missing id, a connector, a
	 * flow, an object a figure holds going anywhere but a group inside that figure, or a
	 * move that would put the group inside itself, and `FlowOrderKeptError` for a flow's
	 * direct child.
	 */
	addObjectsToGroup(
		doc: CanvasDoc,
		groupId: string,
		ids: readonly string[],
	): AddObjectsToGroupResult;
	/**
	 * Take objects out of the group holding them, dropping a group left with nothing and
	 * dissolving one left with a single member. Each lands right after its group (in a
	 * figure, staying in it); nothing moves on the canvas. Throws `DocOperationError`
	 * for a missing id or an object outside any group.
	 */
	removeObjectsFromGroup(
		doc: CanvasDoc,
		ids: readonly string[],
	): RemoveObjectsFromGroupResult;
	/**
	 * Read the group holding an object, or null when it sits at the root or directly in
	 * a flow or a figure. Throws `DocOperationError` when the id is not in the doc.
	 */
	getParentGroup(doc: CanvasDoc, id: string): string | null;
	/**
	 * Read a group's direct children in drawing order; grandchildren belong to the group
	 * between. Throws `DocOperationError` when the id is missing or names something else.
	 */
	getGroupMembers(doc: CanvasDoc, groupId: string): string[];
	/**
	 * Put texts and figures from the root or a flow into a flow, or move a flow's children
	 * within it, in the order given from `index` (0 is the top, counted once they are
	 * taken out; omitted is after the last). Nothing is written but the order:
	 * layoutFlows places and stacks them. Throws `DocOperationError` for a flow id that
	 * is not a flow, a repeated or missing id, any type but a text or a figure, a text a
	 * group or a figure holds, or an index out of range.
	 */
	placeInFlow(
		doc: CanvasDoc,
		flowId: string,
		ids: readonly string[],
		index?: number,
	): void;
	/**
	 * Take a flow's texts out to the end of the root, in the order given, each keeping
	 * its place, its block layout and its width; expects a laid-out document.
	 * Throws `DocOperationError` for a repeated or missing id, one no flow holds
	 * directly, or a figure.
	 */
	removeFromFlow(doc: CanvasDoc, ids: readonly string[]): void;
	/**
	 * Read a flow's direct children top to bottom, each with its type, the box the flow
	 * stacks it by, the start of a text's text and the ids a figure holds directly;
	 * expects a laid-out document. Throws `DocOperationError` when the id is missing or is
	 * not a flow.
	 */
	getFlowOutline(doc: CanvasDoc, flowId: string): FlowChildSummary[];
	/**
	 * Put objects from the root, or directly from another figure, into a figure, appended
	 * in the order given and each keeping its world place; a group moves whole. Throws
	 * `DocOperationError` for a figure id that is not a figure, a repeated or missing id,
	 * a connector, a flow, a figure, a flow's own text, an object a group holds, or one
	 * already directly in the figure.
	 */
	placeInFigure(doc: CanvasDoc, figureId: string, ids: readonly string[]): void;
	/**
	 * Take objects a figure holds directly out to the end of the root, in the order
	 * given, each keeping its world place. Throws `DocOperationError` for a repeated or
	 * missing id, one in no figure, or one a group inside a figure holds.
	 */
	removeFromFigure(doc: CanvasDoc, ids: readonly string[]): void;
	/**
	 * Read the combined bounding box of the given objects, or of the whole doc when `ids` is
	 * omitted; null when nothing measurable was found. Throws `DocOperationError` naming every
	 * id that was not found.
	 */
	getCombinedBounds(doc: CanvasDoc, ids?: readonly string[]): Rect | null;
	/**
	 * Read one object as it sits in the doc — the doc's own object, not a copy, carrying every
	 * field its type declares. Throws `DocOperationError` when the id is not in the doc.
	 */
	getObject(doc: CanvasDoc, id: string): Readonly<ObjectDoc>;
	/**
	 * Read one object's bounding box; null for a type that cannot be measured.
	 * Throws `DocOperationError` when the id is not in the doc.
	 */
	getObjectBounds(doc: CanvasDoc, id: string): Rect | null;
	/**
	 * Summarize every object, group children included and flattened, in drawing order. What a
	 * caller reads instead of the whole doc when it only needs to know what is there. An object
	 * of a type this instance does not know is listed too, flagged `unknownType`.
	 */
	listObjects(doc: CanvasDoc): ObjectSummary[];
	/**
	 * The same summaries, narrowed by type, text, enclosing rect or parent group. Every
	 * condition given must hold. Throws `DocOperationError` when `inGroup` names no group.
	 */
	findObjects(doc: CanvasDoc, filter: ObjectFilter): ObjectSummary[];
	/**
	 * Read the object types this instance handles and what each one can do — which are
	 * creatable, which accept a connector, what text and geometry they carry. Takes no doc:
	 * it answers from the definitions the instance was built with.
	 */
	listTypes(): ObjectTypeSummary[];
	/**
	 * Lay out every flow in the document (see the package's `layoutFlows`), against the
	 * definitions this instance was built with. Unlike the editing ops it never mutates
	 * `doc`: it returns `doc` itself when there is nothing to change and a new document
	 * otherwise. The ops leave a flow's children where they put them; a host calls this
	 * once its ops are done, and once after reading a document. Measures text, so a text
	 * measurement must have been offered where a flow holds any.
	 */
	layoutFlows(doc: CanvasDoc): CanvasDoc;
};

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
	return {
		addObject: (doc, type, params) => addObject(doc, type, params, definitions),
		addObjects: (doc, entries) => addObjects(doc, entries, definitions),
		connect: (doc, params) => connect(doc, params, definitions),
		connectMany: (doc, entries) => connectMany(doc, entries, definitions),
		deleteObjects: (doc, ids) => deleteObjects(doc, ids, definitions),
		setPosition: (doc, id, params) => setPosition(doc, id, params, definitions),
		setPositions: (doc, entries) => setPositions(doc, entries, definitions),
		translateObjects: (doc, ids, deltaX, deltaY) =>
			translateObjects(doc, ids, deltaX, deltaY, definitions),
		resizeObject: (doc, id, params) =>
			resizeObject(doc, id, params, definitions),
		resizeObjects: (doc, entries) => resizeObjects(doc, entries, definitions),
		setHeightMode: (doc, ids, params) =>
			setHeightMode(doc, ids, params, definitions),
		setStyle: (doc, ids, style) => setStyle(doc, ids, style, definitions),
		setBackground,
		setView,
		setMeta: (doc, params) => setMeta(doc, params, definitions),
		setExtraProps: (doc, id, extraProps) =>
			setExtraProps(doc, id, extraProps, definitions),
		replaceObject: (doc, id, replacement) =>
			replaceObject(doc, id, replacement, validatorRegistry, definitions),
		setInlineTextStyle: (doc, id, params) =>
			setInlineTextStyle(doc, id, params, definitions),
		setInlineTextStyles: (doc, entries) =>
			setInlineTextStyles(doc, entries, definitions),
		setRotation: (doc, ids, rotation) =>
			setRotation(doc, ids, rotation, definitions),
		setPoints: (doc, id, points) => setPoints(doc, id, points, definitions),
		setPointsMany: (doc, entries) => setPointsMany(doc, entries, definitions),
		reorderObjects: (doc, ids, placement) =>
			reorderObjects(doc, ids, placement, definitions),
		getZOrder: (doc, id) => getZOrder(doc, id, definitions),
		setText: (doc, id, text, slot) => setText(doc, id, text, slot, definitions),
		setTexts: (doc, entries) => setTexts(doc, entries, definitions),
		getText: (doc, id, slot) => getText(doc, id, slot, definitions),
		updateConnector: (doc, id, params) =>
			updateConnector(doc, id, params, definitions),
		updateConnectors: (doc, entries) =>
			updateConnectors(doc, entries, definitions),
		remapConnectPoints: (doc, ownerId, remap) =>
			remapConnectPoints(doc, ownerId, remap, definitions),
		getConnectors: (doc, id) => getConnectors(doc, id, definitions),
		getConnectedObjects: (doc, id) => getConnectedObjects(doc, id, definitions),
		alignObjects: (doc, ids, edge) => alignObjects(doc, ids, edge, definitions),
		distributeObjects: (doc, ids, axis, spacing) =>
			distributeObjects(doc, ids, axis, spacing, definitions),
		layoutObjects: (doc, ids, params = {}) =>
			layoutObjects(doc, ids, params, definitions),
		routeConnectors: (doc, ids) => routeConnectors(doc, ids, definitions),
		groupObjects: (doc, ids) => groupObjects(doc, ids, definitions),
		dissolveGroup: (doc, id) => dissolveGroup(doc, id, definitions),
		dissolveGroups: (doc, ids) => dissolveGroups(doc, ids, definitions),
		addObjectsToGroup: (doc, groupId, ids) =>
			addObjectsToGroup(doc, groupId, ids, definitions),
		removeObjectsFromGroup: (doc, ids) =>
			removeObjectsFromGroup(doc, ids, definitions),
		getParentGroup: (doc, id) => getParentGroup(doc, id, definitions),
		getGroupMembers: (doc, groupId) =>
			getGroupMembers(doc, groupId, definitions),
		placeInFlow: (doc, flowId, ids, index) =>
			placeInFlow(doc, flowId, ids, index, definitions),
		removeFromFlow: (doc, ids) => removeFromFlow(doc, ids, definitions),
		getFlowOutline: (doc, flowId) => getFlowOutline(doc, flowId, definitions),
		placeInFigure: (doc, figureId, ids) =>
			placeInFigure(doc, figureId, ids, definitions),
		removeFromFigure: (doc, ids) => removeFromFigure(doc, ids, definitions),
		getCombinedBounds: (doc, ids) => getCombinedBounds(doc, ids, definitions),
		getObject: (doc, id) => getObject(doc, id, definitions),
		getObjectBounds: (doc, id) => getObjectBounds(doc, id, definitions),
		listObjects: (doc) => listObjects(doc, definitions),
		findObjects: (doc, filter) => findObjects(doc, filter, definitions),
		listTypes: () => listTypes(definitions),
		layoutFlows: (doc) => layoutFlows(doc, definitions),
	};
};
