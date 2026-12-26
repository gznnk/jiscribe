import { isObject } from "@jiscribe/basic-validators";
import type { Point } from "@jiscribe/geometry";

import { DocOperationError } from "./errors";
import { batchItemError } from "./utils/batchErrors";
import {
	type AnchorHandleId,
	buildAnchor,
	buildEndpoint,
	buildFreeEndpoint,
	type ConnectorEnd,
	requireConnectable,
	requireOfferedConnectPoint,
	requireOwnedEnd,
	requireSingleEndpointTarget,
} from "./utils/connectorEndpoints";
import type { AllocateId } from "./utils/ids";
import {
	findRepeatedIds,
	locateObjects,
	type ObjectLocation,
	rejectIds,
	requireLocatedObject,
	requireObject,
	visitObjects,
} from "./utils/objectAccess";
import { writeDocPoints } from "./utils/polyFields";
import { readConnectorLabelText } from "./utils/textFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import { ConnectorFeatures } from "../model/objects/connector/ConnectorDoc";
import type { ArrowType } from "../model/objects/types/ArrowType";
import { type ConnectorRouting } from "../model/objects/types/ConnectorRouting";
import type {
	EdgeAnchorSide,
	EndpointRef,
	OwnedEndpointRef,
} from "../model/objects/types/EndpointRef";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import { defaultRoutingForAnchors } from "../rules/connector/defaultRoutingForAnchors";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import { validateArrowFields } from "../validators/fieldGroups/validateStyleFields";

export type ConnectParams = {
	/**
	 * Id of the object the connector leaves; must exist in the root tree and be connectable.
	 * Give `sourcePoint` instead to leave the end hanging, never both.
	 */
	sourceId?: string;
	/**
	 * Id of the object the connector enters; must exist in the root tree and be connectable.
	 * Give `targetPoint` instead to leave the end hanging, never both.
	 */
	targetId?: string;
	/**
	 * World coordinate the connector leaves from when the end attaches to no object; exclusive
	 * with `sourceId` and with `sourceAnchor`. The point stays put while shapes move, and the
	 * other end must be attached, since a line hanging on nothing is a polyline.
	 */
	sourcePoint?: Point;
	/**
	 * World coordinate the connector runs to when the end attaches to no object; exclusive
	 * with `targetId` and with `targetAnchor`. The point stays put while shapes move, and the
	 * other end must be attached, since a line hanging on nothing is a polyline.
	 */
	targetPoint?: Point;
	/** Where on the source object the connector leaves; omitted means "center". */
	sourceAnchor?: AnchorHandleId;
	/** Where on the target object the connector enters; omitted means "center". */
	targetAnchor?: AnchorHandleId;
	/** Arrowhead at the source end; omitted leaves the property off the doc entirely. */
	startArrow?: ArrowType;
	/** Arrowhead at the target end; omitted leaves the property off the doc entirely. */
	endArrow?: ArrowType;
	/**
	 * Factor on both arrowheads' size, ARROW_SCALE_MIN..ARROW_SCALE_MAX (0.2..4); omitted
	 * leaves the property off the doc entirely, which draws them at 1.
	 */
	arrowScale?: number;
	/** Label drawn on the line; omitted or empty leaves the connector unlabelled. */
	label?: string;
	/**
	 * Where the label sits along the line, 0 at the source to 1 at the target; needs `label`
	 * text. Omitted leaves the property off the label.
	 */
	labelPosition?: number;
	/**
	 * How far the label sits off the line, in px; the sign picks the side. Needs `label`
	 * text. Omitted leaves the property off the label.
	 */
	labelOffset?: number;
	/**
	 * Line shape; omitted derives it from the anchors, which is what makes a
	 * centre-to-centre connector straight. A free end derives like an edge anchor, so
	 * it stays right-angled unless the other end is a centre.
	 */
	routing?: ConnectorRouting;
	/**
	 * Corners the route bends at, in world coordinates, source → target; endpoint
	 * coordinates are not included. Omitted or empty lets the engine route the whole path.
	 */
	points?: readonly Point[];
};

/** The objects the entries ask their ends to attach to, for one walk to locate them all. */
const collectRequestedOwnerIds = (
	entries: readonly ConnectParams[],
): Set<string> => {
	const ownerIds = new Set<string>();
	for (const { sourceId, targetId } of entries) {
		if (sourceId !== undefined) {
			ownerIds.add(sourceId);
		}
		if (targetId !== undefined) {
			ownerIds.add(targetId);
		}
	}
	return ownerIds;
};

/**
 * Refuses an `arrowScale` the document could not hold, with the doc validator's own
 * constraint, before anything is written.
 *
 * @param arrowScale - The requested factor; undefined is not asked for and passes
 * @throws {@link DocOperationError} naming the field and its range
 */
const requireValidArrowScale = (arrowScale: number | undefined): void => {
	if (arrowScale === undefined) {
		return;
	}
	const [diagnostic] = validateArrowFields({ arrowScale }, "");
	if (diagnostic !== undefined) {
		throw new DocOperationError(`arrowScale: ${diagnostic.message}`);
	}
};

/** Endpoint for one end: attached to an object, or standing at a coordinate. */
const buildRequestedEndpoint = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	end: ConnectorEnd,
	ownerId: string | undefined,
	point: Point | undefined,
	anchorId: AnchorHandleId | undefined,
	definitions: DocDefinitions,
): EndpointRef => {
	requireSingleEndpointTarget(end, ownerId, point, anchorId);
	if (point !== undefined) {
		return buildFreeEndpoint(point, end);
	}
	if (ownerId === undefined) {
		throw new DocOperationError(
			`the ${end} end got neither ${end}Id nor ${end}Point; give ${end}Id to attach it to an object, or ${end}Point to leave it standing at a coordinate`,
		);
	}
	return buildEndpoint(
		locatedObjects,
		requireConnectable(locatedObjects, ownerId, definitions),
		anchorId,
		definitions,
	);
};

/**
 * Build the connector `connect` would push, id included, without touching the document.
 *
 * @param locatedObjects - What locateObjects found in the document for the ends' owners
 * @param allocateId - Shared by every connector of one op, so a staged one's id is never
 *   handed out again
 */
const buildConnector = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	params: ConnectParams,
	definitions: DocDefinitions,
	allocateId: AllocateId,
): ObjectDoc => {
	const hasLabelText = params.label !== undefined && params.label !== "";
	if (
		!hasLabelText &&
		(params.labelPosition !== undefined || params.labelOffset !== undefined)
	) {
		throw new DocOperationError(
			"labelPosition / labelOffset need label text; pass label as well",
		);
	}
	requireValidArrowScale(params.arrowScale);
	const source = buildRequestedEndpoint(
		locatedObjects,
		"source",
		params.sourceId,
		params.sourcePoint,
		params.sourceAnchor,
		definitions,
	);
	const target = buildRequestedEndpoint(
		locatedObjects,
		"target",
		params.targetId,
		params.targetPoint,
		params.targetAnchor,
		definitions,
	);
	requireOwnedEnd(source, target);

	const id = allocateId("connector");
	// A center endpoint defaults to straight; anchors that carry a direction, and free ends,
	// leave routing omitted.
	const routing =
		params.routing ?? defaultRoutingForAnchors(source.anchor, target.anchor);
	const connector = {
		id,
		type: "connector",
		source,
		target,
		...(routing !== undefined ? { routing } : {}),
		...(params.startArrow !== undefined
			? { startArrow: params.startArrow }
			: {}),
		...(params.endArrow !== undefined ? { endArrow: params.endArrow } : {}),
		...(params.arrowScale !== undefined
			? { arrowScale: params.arrowScale }
			: {}),
		...(hasLabelText
			? {
					label: {
						text: params.label,
						...(params.labelPosition !== undefined
							? { position: params.labelPosition }
							: {}),
						...(params.labelOffset !== undefined
							? { offset: params.labelOffset }
							: {}),
					},
				}
			: {}),
	};
	writeDocPoints(connector, params.points ?? [], ConnectorFeatures);
	return connector as unknown as ObjectDoc;
};

/**
 * Connect two ends with a connector and return the generated id.
 *
 * Each end goes to an object (`sourceId` / `targetId`) or to a bare coordinate
 * (`sourcePoint` / `targetPoint`), never to both and never to neither. At least one end must
 * be attached: two loose ends make a polyline, which the doc model rejects as a connector.
 *
 * @param doc - Mutated in place: the created connector is pushed onto `doc.root`
 * @param params - Both endpoints, plus optional anchors, arrowheads, label, label placement
 *   and route; the anchor kinds decide the default routing, so a center endpoint yields a
 *   straight line
 * @param definitions - Type table whose `features.connectable` decides which endpoints are legal
 * @param allocateId - Built from the file's own document (createIdAllocator), so the id is
 *   unique across the whole file, embedded canvases' documents included
 * @returns The id assigned to the new connector, `connector-N` unique across the file
 * @throws {@link DocOperationError} with a user-facing message when an end names both an object
 *   and a point or neither, when an object is missing from the root tree, is not connectable,
 *   carries an unusable edge anchor (see {@link AnchorHandleId}) or is asked for a connect point
 *   it does not offer (the message lists the ones it does), when a point is not finite, when
 *   both ends would be free, when `labelPosition` / `labelOffset` is given without
 *   non-empty `label` text, or when `arrowScale` is outside its range
 */
export const connect = (
	doc: CanvasDoc,
	params: ConnectParams,
	definitions: DocDefinitions,
	allocateId: AllocateId,
): string => {
	const connector = buildConnector(
		locateObjects(doc, collectRequestedOwnerIds([params]), definitions),
		params,
		definitions,
		allocateId,
	);
	doc.root.push(connector);
	return connector.id;
};

/**
 * Draw several connectors in one go and return their ids in the order given, mutating `doc`
 * in place.
 *
 * Each connector is built exactly as {@link connect} would build it, and every one is built
 * before any is pushed, so a call that throws leaves the document untouched. Endpoints are
 * resolved against the document as it stands, which means **an id created earlier in the same
 * batch cannot be connected to**: add the objects with `addObjects` first, then connect them.
 *
 * @param doc - Mutated in place: the created connectors are pushed onto `doc.root`, in the
 *   order they appear in `entries`
 * @param entries - One endpoint pair per connector, with the same optional anchors,
 *   arrowheads, label, label placement and route `connect` takes; an empty array is a no-op
 *   returning an empty array. Several connectors may name the same object and anchor
 * @param definitions - Type table whose `features.connectable` decides which endpoints are legal
 * @param allocateId - Built from the file's own document, as {@link connect} takes it
 * @returns The assigned ids, positionally matching `entries`
 * @throws {@link DocOperationError} for anything {@link connect} rejects, prefixed with
 *   `entries[i]` so the offending element can be told apart
 */
export const connectMany = (
	doc: CanvasDoc,
	entries: readonly ConnectParams[],
	definitions: DocDefinitions,
	allocateId: AllocateId,
): string[] => {
	// Nothing is pushed until every entry is built, so the owners located up front stay
	// what each entry would find on its own.
	const locatedObjects = locateObjects(
		doc,
		collectRequestedOwnerIds(entries),
		definitions,
	);
	const staged: ObjectDoc[] = [];
	entries.forEach((params, index) => {
		let connector: ObjectDoc;
		try {
			connector = buildConnector(
				locatedObjects,
				params,
				definitions,
				allocateId,
			);
		} catch (error) {
			throw batchItemError("entries", index, undefined, error);
		}
		staged.push(connector);
	});

	for (const connector of staged) {
		doc.root.push(connector);
	}
	return staged.map((connector) => connector.id);
};

export type UpdateConnectorParams = {
	/** Re-attach the source end to this object; omitted keeps the object it is on. */
	sourceId?: string;
	/** Re-attach the target end to this object; omitted keeps the object it is on. */
	targetId?: string;
	/**
	 * Detach the source end and stand it at this world coordinate; exclusive with `sourceId`
	 * and `sourceAnchor`, and refused when it would leave both ends unattached.
	 */
	sourcePoint?: Point;
	/**
	 * Detach the target end and stand it at this world coordinate; exclusive with `targetId`
	 * and `targetAnchor`, and refused when it would leave both ends unattached.
	 */
	targetPoint?: Point;
	/** Move the source end to this anchor; omitted keeps the current anchor. */
	sourceAnchor?: AnchorHandleId;
	/** Move the target end to this anchor; omitted keeps the current anchor. */
	targetAnchor?: AnchorHandleId;
	/** Arrowhead at the source end; "None" removes it. */
	startArrow?: ArrowType;
	/** Arrowhead at the target end; "None" removes it. */
	endArrow?: ArrowType;
	/**
	 * Factor on both arrowheads' size, ARROW_SCALE_MIN..ARROW_SCALE_MAX (0.2..4); omitted
	 * keeps it.
	 */
	arrowScale?: number;
	/** Line shape; omitted keeps it, except when re-anchoring a connector that never set one. */
	routing?: ConnectorRouting;
	/**
	 * The route's corners, in world coordinates, source → target; endpoint coordinates are
	 * not included. An empty array hands the whole route back to the engine.
	 */
	points?: readonly Point[];
	/** Where the label sits along the line, 0 at the source to 1 at the target. */
	labelPosition?: number;
	/** How far the label sits off the line, in px; the sign picks the side. */
	labelOffset?: number;
};

/** Rebuild one end, keeping whatever the params leave out; undefined leaves the end alone. */
const nextEndpoint = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	end: ConnectorEnd,
	current: EndpointRef | undefined,
	ownerId: string | undefined,
	point: Point | undefined,
	anchorId: AnchorHandleId | undefined,
	definitions: DocDefinitions,
): EndpointRef | undefined => {
	requireSingleEndpointTarget(end, ownerId, point, anchorId);
	if (point !== undefined) {
		return buildFreeEndpoint(point, end);
	}
	if (ownerId === undefined && anchorId === undefined) {
		return undefined;
	}
	const nextOwnerId = ownerId ?? current?.owner?.id;
	if (nextOwnerId === undefined) {
		throw new DocOperationError(
			`the ${end} end is not attached to an object, so give ${end}Id to attach it`,
		);
	}
	requireConnectable(locatedObjects, nextOwnerId, definitions);
	// A free anchor carries a coordinate that means nothing once the end is owned.
	const keptAnchor =
		current?.anchor !== undefined && current.anchor.kind !== "free"
			? current.anchor
			: undefined;
	// A kept connect point is checked too: the end may be moving to an owner that does not
	// offer it.
	const anchor =
		anchorId !== undefined
			? buildAnchor(anchorId)
			: (keptAnchor ?? { kind: "center" });
	return {
		owner: { id: nextOwnerId },
		anchor: requireOfferedConnectPoint(
			locatedObjects,
			nextOwnerId,
			anchor,
			definitions,
		),
	};
};

/**
 * The label record a placement will be written to.
 *
 * @returns undefined when the params ask for no placement, so the caller writes nothing
 * @throws {@link DocOperationError} when a placement is asked for on a connector that
 *   carries no label
 */
const requireLabelRecord = (
	connector: ObjectRecord,
	params: UpdateConnectorParams,
): Record<string, unknown> | undefined => {
	if (params.labelPosition === undefined && params.labelOffset === undefined) {
		return undefined;
	}
	const label = connector.label;
	if (!isObject(label) || readConnectorLabelText(connector) === "") {
		throw new DocOperationError(
			`${connector.id} has no label to place; give it label text first`,
		);
	}
	return label;
};

/**
 * One validated connector change: the endpoints as they are about to be stored, and the
 * record a label placement goes on. Everything here is decided while the doc is still
 * untouched, so writing it out cannot fail.
 */
type ConnectorWrite = {
	/** The connector being changed. */
	connector: ObjectRecord;
	/** Endpoint to store on the source end; undefined leaves that end as it is. */
	source: EndpointRef | undefined;
	/** Endpoint to store on the target end; undefined leaves that end as it is. */
	target: EndpointRef | undefined;
	/** Record `labelPosition` / `labelOffset` go on; undefined when neither was given. */
	label: Record<string, unknown> | undefined;
	/** The requested change, which the fields written verbatim are read back from. */
	params: UpdateConnectorParams;
};

/**
 * Locate what the entries' connector changes read: the connectors, then the owners they
 * are attached to now and the ones the entries move them to. Which owners a connector
 * keeps only shows once it is found, hence the second walk.
 */
const locateConnectorUpdateObjects = (
	doc: CanvasDoc,
	entries: readonly UpdateConnectorEntry[],
	definitions: DocDefinitions,
): Map<string, ObjectLocation> => {
	const connectorIds = new Set(entries.map(({ id }) => id));
	const connectorLocations = locateObjects(doc, connectorIds, definitions);
	const wantedIds = new Set(connectorIds);
	for (const { id, sourceId, targetId } of entries) {
		const connector = connectorLocations.get(id)?.object;
		if (connector !== undefined && isConnectorObject(connector)) {
			for (const ownerId of endpointOwnerIds(connector)) {
				wantedIds.add(ownerId);
			}
		}
		if (sourceId !== undefined) {
			wantedIds.add(sourceId);
		}
		if (targetId !== undefined) {
			wantedIds.add(targetId);
		}
	}
	return locateObjects(doc, wantedIds, definitions);
};

/**
 * Resolve one connector change, failing before any of it is written.
 *
 * @param locatedObjects - What {@link locateConnectorUpdateObjects} found for the entry
 */
const planConnectorUpdate = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	id: string,
	params: UpdateConnectorParams,
	definitions: DocDefinitions,
): ConnectorWrite => {
	const { object } = requireLocatedObject(locatedObjects, id);
	if (!isConnectorObject(object)) {
		throw new DocOperationError(`${id} is "${object.type}", not a connector`);
	}
	requireValidArrowScale(params.arrowScale);

	const currentSource = object.source as EndpointRef;
	const currentTarget = object.target as EndpointRef;
	const source = nextEndpoint(
		locatedObjects,
		"source",
		currentSource,
		params.sourceId,
		params.sourcePoint,
		params.sourceAnchor,
		definitions,
	);
	const target = nextEndpoint(
		locatedObjects,
		"target",
		currentTarget,
		params.targetId,
		params.targetPoint,
		params.targetAnchor,
		definitions,
	);
	if (source !== undefined || target !== undefined) {
		requireOwnedEnd(source ?? currentSource, target ?? currentTarget);
	}
	return {
		connector: object,
		source,
		target,
		label: requireLabelRecord(object, params),
		params,
	};
};

/** Write out a planned change; every value it stores has already been checked. */
const applyConnectorUpdate = ({
	connector,
	source,
	target,
	label,
	params,
}: ConnectorWrite): void => {
	if (label !== undefined) {
		if (params.labelPosition !== undefined) {
			label.position = params.labelPosition;
		}
		if (params.labelOffset !== undefined) {
			label.offset = params.labelOffset;
		}
	}

	if (source !== undefined) {
		connector.source = source;
	}
	if (target !== undefined) {
		connector.target = target;
	}

	if (params.routing !== undefined) {
		connector.routing = params.routing;
	} else if (
		(source !== undefined || target !== undefined) &&
		connector.routing === undefined
	) {
		// No stored routing means the connector never chose one, so the anchors decide it
		// exactly as they do at creation (see defaultRoutingForAnchors).
		const derived = defaultRoutingForAnchors(
			(connector.source as EndpointRef).anchor,
			(connector.target as EndpointRef).anchor,
		);
		if (derived !== undefined) {
			connector.routing = derived;
		}
	}

	if (params.points !== undefined) {
		writeDocPoints(connector, params.points, ConnectorFeatures);
	}
	if (params.startArrow !== undefined) {
		connector.startArrow = params.startArrow;
	}
	if (params.endArrow !== undefined) {
		connector.endArrow = params.endArrow;
	}
	if (params.arrowScale !== undefined) {
		connector.arrowScale = params.arrowScale;
	}
};

/**
 * Change an existing connector: where it attaches, how it is routed, its arrowheads and
 * their size, and where its label sits. Mutates `doc` in place.
 *
 * This is the way out of a route that crosses the wrong shape — pin the ends to the edges
 * facing each other, or give the corners explicitly through `points`. A non-empty `points`
 * **is** the path, so the engine no longer routes around anything; pass `[]` to hand the
 * route back to it.
 *
 * @param doc - Mutated in place
 * @param id - Id of the connector to change; must exist and be a connector
 * @param params - The properties to change; omitted ones are kept. Re-anchoring a connector
 *   that never stored a `routing` re-derives the default, so pinning both ends to edges
 *   turns a straight line into a right-angled one
 * @param definitions - Type table whose `features.connectable` decides which endpoints are legal
 * @throws {@link DocOperationError} when the id is missing or is not a connector, when an end
 *   names both an object and a point, when a new endpoint is missing, not connectable or
 *   carries an unusable edge anchor (see {@link AnchorHandleId}), when an end would name a
 *   connect point its owner does not offer — a kept one included, when the end moves to
 *   another owner — when detaching would leave
 *   both ends free, when a label placement is given for a connector that has no label, or
 *   when `arrowScale` is outside its range
 */
export const updateConnector = (
	doc: CanvasDoc,
	id: string,
	params: UpdateConnectorParams,
	definitions: DocDefinitions,
): void => {
	applyConnectorUpdate(
		planConnectorUpdate(
			locateConnectorUpdateObjects(doc, [{ ...params, id }], definitions),
			id,
			params,
			definitions,
		),
	);
};

/** One connector's changes in an {@link updateConnectors} call. */
export type UpdateConnectorEntry = {
	/**
	 * Id of the connector to change; must exist, be a connector, and appear only once
	 * in the call.
	 */
	id: string;
} & UpdateConnectorParams;

/**
 * Change several connectors in one call, mutating `doc` in place.
 *
 * Every entry is resolved against the document as it stands before the call, and only
 * then written, so a call that throws leaves the document exactly as it was — a loop of
 * {@link updateConnector} would stop half way through with the earlier connectors
 * already re-attached.
 *
 * @param doc - Mutated in place
 * @param entries - One entry per connector, written in the order given; an empty array is
 *   a no-op. An id may appear only once: two entries for one connector would each be
 *   checked against the endpoints it had before the call, and a pair that detaches one
 *   end each would pass both checks and still leave the connector attached to nothing
 * @param definitions - Type table whose `features.connectable` decides which endpoints
 *   are legal
 * @throws {@link DocOperationError} naming every repeated id, or for any reason
 *   {@link updateConnector} throws for, with the offending entry named as `entries[i] (id)`
 *   and the document still untouched
 */
export const updateConnectors = (
	doc: CanvasDoc,
	entries: readonly UpdateConnectorEntry[],
	definitions: DocDefinitions,
): void => {
	rejectIds(
		findRepeatedIds(entries.map(({ id }) => id)),
		"given more than once; put every change to one connector in a single entry",
	);
	// Every entry is planned before any is written, so the objects located up front stay
	// what each entry would find on its own.
	const locatedObjects = locateConnectorUpdateObjects(
		doc,
		entries,
		definitions,
	);
	const writes = entries.map((entry, index) => {
		try {
			return planConnectorUpdate(locatedObjects, entry.id, entry, definitions);
		} catch (error) {
			throw batchItemError("entries", index, entry.id, error);
		}
	});
	for (const write of writes) {
		applyConnectorUpdate(write);
	}
};

/** One connector end {@link remapConnectPoints} moved. */
export type RemappedConnectorEnd = {
	/** Id of the connector the end belongs to. */
	connectorId: string;
	/** Which of its two ends moved; a self-connector can contribute both. */
	end: ConnectorEnd;
	/** The anchor the end names now, as stored. */
	anchor: OwnedEndpointRef["anchor"];
};

/** One remap value checked and copied, so the doc never holds the caller's object. */
const buildRemapAnchor = (
	locatedObjects: ReadonlyMap<string, ObjectLocation>,
	ownerId: string,
	fromId: string,
	value: unknown,
	definitions: DocDefinitions,
): OwnedEndpointRef["anchor"] => {
	const anchor = (
		typeof value === "object" && value !== null ? value : {}
	) as Record<string, unknown>;
	try {
		if (anchor.kind === "center") {
			return buildAnchor("center");
		}
		if (anchor.kind === "connectPoint") {
			if (typeof anchor.id !== "string" || anchor.id === "") {
				throw new DocOperationError(
					`a connectPoint anchor needs a non-empty id, got ${JSON.stringify(anchor.id)}`,
				);
			}
			if (anchor.id === "center") {
				throw new DocOperationError(
					'"center" is not a connectPoint id; give { kind: "center" } instead',
				);
			}
			return requireOfferedConnectPoint(
				locatedObjects,
				ownerId,
				{ kind: "connectPoint", id: anchor.id },
				definitions,
			);
		}
		if (anchor.kind === "edge") {
			return buildAnchor({
				side: anchor.side as EdgeAnchorSide,
				t: anchor.t as number,
			});
		}
		throw new DocOperationError(
			`anchor kind must be connectPoint / edge / center, got ${JSON.stringify(anchor.kind)}`,
		);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new DocOperationError(`connect point remap "${fromId}": ${message}`);
	}
};

/** Whether the remap would leave the end naming the very connect point it names now. */
const isUnchangedConnectPoint = (
	fromId: string,
	anchor: OwnedEndpointRef["anchor"],
): boolean => anchor.kind === "connectPoint" && anchor.id === fromId;

/**
 * Re-point the connector ends attached to one object's connect points, after the object
 * renumbered or moved them (an ER entity inserting a column). Mutates `doc` in place.
 *
 * Every end is looked up once against the id it names before the call, so a swap
 * (`a → b`, `b → a`) exchanges the two ends rather than mapping one of them twice. A
 * connector that never stored a `routing` re-derives it from its new anchors, as
 * {@link updateConnector} does when re-anchoring.
 *
 * @param doc - Mutated in place; connectors are looked for through the whole tree,
 *   group children included
 * @param ownerId - Id of the object whose connect points moved; must exist in the root
 *   tree. Only ends owned by it are touched
 * @param remap - Keyed by the `connectPoint` id an end names before the change, valued by
 *   the anchor it should name after it: a `connectPoint` with an id the owner offers as
 *   `doc` now holds it (see listConnectPointIds), an `edge` with a known side and a finite
 *   `t` in 0..1, or a `center`. Ends
 *   on edge or center anchors and ids absent here are left alone; an entry mapping an id
 *   to itself is a no-op. An empty map is a no-op
 * @param definitions - Type table the owner's declared connect points are read from
 * @returns The ends that moved, in document order (depth-first, source before target),
 *   each with the anchor it now names; an end mapped to its own id is not listed
 * @throws {@link DocOperationError} when `ownerId` is not in the doc or a remap value is
 *   not one of the anchors above, having written nothing
 */
export const remapConnectPoints = (
	doc: CanvasDoc,
	ownerId: string,
	remap: Readonly<Record<string, OwnedEndpointRef["anchor"]>>,
	definitions: DocDefinitions,
): RemappedConnectorEnd[] => {
	const ownerLocations = new Map([
		[ownerId, requireObject(doc, ownerId, definitions)],
	]);
	const anchorsByFromId = new Map(
		Object.entries(remap).map(([fromId, value]) => [
			fromId,
			buildRemapAnchor(ownerLocations, ownerId, fromId, value, definitions),
		]),
	);

	const movedEnds: RemappedConnectorEnd[] = [];
	visitObjects(
		doc.root,
		(object) => {
			if (!isConnectorObject(object)) {
				return;
			}
			let moved = false;
			for (const end of ["source", "target"] as const) {
				const endpoint = object[end] as EndpointRef;
				if (
					endpoint.owner?.id !== ownerId ||
					endpoint.anchor.kind !== "connectPoint"
				) {
					continue;
				}
				const fromId = endpoint.anchor.id;
				const anchor = anchorsByFromId.get(fromId);
				if (anchor === undefined || isUnchangedConnectPoint(fromId, anchor)) {
					continue;
				}
				object[end] = { owner: { id: ownerId }, anchor: { ...anchor } };
				movedEnds.push({ connectorId: object.id, end, anchor: { ...anchor } });
				moved = true;
			}
			if (moved && object.routing === undefined) {
				const derived = defaultRoutingForAnchors(
					(object.source as EndpointRef).anchor,
					(object.target as EndpointRef).anchor,
				);
				if (derived !== undefined) {
					object.routing = derived;
				}
			}
		},
		definitions,
	);
	return movedEnds;
};

/** The objects a connector's two ends are attached to; a free end contributes nothing. */
const endpointOwnerIds = (connector: ObjectRecord): string[] =>
	[connector.source, connector.target].flatMap((endpoint) => {
		const ownerId = (endpoint as EndpointRef | undefined)?.owner?.id;
		return ownerId === undefined ? [] : [ownerId];
	});

/** The connectors holding `id` at either end, in drawing order, `id` itself unchecked. */
const collectConnectors = (doc: CanvasDoc, id: string): ObjectRecord[] =>
	(doc.root as ObjectRecord[]).filter(
		(object) =>
			isConnectorObject(object) && endpointOwnerIds(object).includes(id),
	);

/**
 * The connectors attached to one object, in drawing order — what tells a caller which
 * lines a shape carries before moving, restyling or deleting it.
 *
 * @param doc - Searched but not modified; only `doc.root` is scanned, a connector being
 *   barred from a group's children (see checkStructure)
 * @param id - Id of the object the connectors hang on; must exist in the root tree.
 *   A connector's own id yields an empty array, since a connector is never an endpoint owner
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The id of every connector holding `id` at either end, in drawing order, each
 *   listed once however many of its ends are on it, so a self-loop appears the same as any
 *   other; empty when nothing is attached to the object. Pass one to {@link getObject} for
 *   the connector itself, or to {@link updateConnector} to change it
 * @throws {@link DocOperationError} when no object carries the id
 */
export const getConnectors = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): string[] => {
	requireObject(doc, id, definitions);
	return collectConnectors(doc, id).map(({ id: connectorId }) => connectorId);
};

/**
 * The objects at the far end of the connectors attached to one object — its neighbours in
 * the graph the diagram draws.
 *
 * @param doc - Searched but not modified
 * @param id - Id of the object to start from; must exist in the root tree
 * @param definitions - Type table deciding which objects' children the lookup descends into
 * @returns The other end's owner id per connector, in the connectors' drawing order and
 *   each listed once however many connectors lead to it. A free end contributes nothing,
 *   and a self-loop leaves `id` out of its own result, so the length is not the number of
 *   connectors {@link getConnectors} returns
 * @throws {@link DocOperationError} when no object carries the id
 */
export const getConnectedObjects = (
	doc: CanvasDoc,
	id: string,
	definitions: DocDefinitions,
): string[] => {
	requireObject(doc, id, definitions);
	const ownerIds = collectConnectors(doc, id).flatMap(endpointOwnerIds);
	return [...new Set(ownerIds)].filter((ownerId) => ownerId !== id);
};
