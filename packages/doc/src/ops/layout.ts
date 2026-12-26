import type { Rect } from "@jiscribe/geometry";
import {
	LayoutDirections,
	calcFacingSides,
	computeLayeredLayout,
	createTakenEnds,
	type LaidOutEdge,
	type LayeredLayoutResult,
	type LayoutDirection,
	type LayoutEdgeAnchor,
	type LayoutGraphContainer,
	type LayoutGraphEdge,
	type LayoutGraphNode,
	type LayoutSide,
	type TakenEnd,
} from "@jiscribe/layout";

import { DocOperationError } from "./errors";
import { buildEndpoint } from "./utils/connectorEndpoints";
import { createConnectPlacesReader } from "./utils/connectPlaces";
import {
	readLayoutAnchorRanges,
	readLayoutAnchorBodyRanges,
	readLayoutNodeAnchorFields,
	resolveLayoutAnchorShape,
} from "./utils/layoutAnchorShapes";
import { readOwnerId } from "./utils/layoutConnectorEnds";
import { readLayoutVisualMargin } from "./utils/layoutLabelTextMeasures";
import { restackConnectorsUnderLabelTexts } from "./utils/layoutLabelTextRestack";
import {
	type PlacedContainer,
	type PlacedNode,
	collectPlacements,
} from "./utils/layoutPlacements";
import { requireFiniteNumber } from "./utils/numberArgs";
import {
	listObjectIdsInTreeOrder,
	locateObjects,
	requireObjects,
	visitObjects,
} from "./utils/objectAccess";
import { requireObjectBounds, translateObject } from "./utils/objectGeometry";
import { writeDocPoints } from "./utils/polyFields";
import {
	buildConnectorGraphEdge,
	buildPlaceEndpoint,
	buildRoutedEndpoint,
	writeRoutedConnector,
	writeRoutingAfterReroute,
} from "./utils/routedConnectors";
import { isTransformed } from "./utils/transformFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import {
	ConnectorFeatures,
	type ConnectorDoc,
} from "../model/objects/connector/ConnectorDoc";
import { isOnDeclaredConnectPoint } from "../model/objects/types/EndpointRef";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import type { EdgeAnchorOutlineShape } from "../rules/connector/calcEdgeAnchorOutlineRange";
import {
	toAnchorRegionSidePosition,
	toBoxSidePosition,
} from "../rules/connector/convertEdgeAnchorRatio";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import { isSelfLoopConnector } from "../rules/connector/isSelfLoopConnector";
import type { LayoutConnectPlacesReader } from "../rules/connector/layoutConnectPlaces";
import { listEdgeAnchoredEnds } from "../rules/connector/listEdgeAnchoredEnds";
import { isLayoutRouteWritten } from "../rules/connector/routingAfterReroute";
import { unionBounds } from "../rules/geometry/objectBounds";
import { sortEdgesByEndOrder } from "../rules/stacking/sortEdgesByEndOrder";

export type { LayoutDirection } from "@jiscribe/layout";

export type LayoutObjectsParams = {
	/** Which way the flow runs (sources above their targets for `TB`); defaults to `LAYERED_LAYOUT_DEFAULTS` (exported alongside). */
	direction?: LayoutDirection;
	/** Gap in px between neighbours of one rank, 0 or more; defaults to `LAYERED_LAYOUT_DEFAULTS` (exported alongside). */
	nodeSpacing?: number;
	/** Gap in px between one rank and the next, 0 or more; defaults to `LAYERED_LAYOUT_DEFAULTS` (exported alongside). */
	rankSpacing?: number;
};

export type LayoutObjectsResult = {
	/** Ids of the objects that were placed, in the order they were given (or found). */
	nodeIds: string[];
	/** Ids of the containers (groups, and shapes whose type declares `layoutContainer`) sized around their members. */
	containerIds: string[];
	/** Ids of the connectors whose ends were re-anchored or whose routes were rewritten. */
	connectorIds: string[];
	/**
	 * Ids of the connectors on places of their ends' owners
	 * (`ObjectDocDefinition.layoutConnectPlaces`) that were given no route: there was no way
	 * between the boxes, or the drawing, of hundreds of boxes, is too large to route them
	 * all. Both ends are where they were, and the route is left to the engine.
	 */
	unroutedConnectorIds: string[];
	/**
	 * Ids of the connectors moved back in the stacking order, each to just beneath a
	 * shape whose caption it runs under (see restackConnectorsUnderLabelTexts), each parent's in the
	 * order they stood before.
	 */
	restackedConnectorIds: string[];
};

/** Check the parameters before anything is read, so a bad one changes nothing. */
const requireLayoutParams = (params: LayoutObjectsParams): void => {
	for (const name of ["nodeSpacing", "rankSpacing"] as const) {
		const value = params[name];
		if (value === undefined) {
			continue;
		}
		if (requireFiniteNumber(value, name) < 0) {
			throw new DocOperationError(`${name} must be 0 or more, got ${value}`);
		}
	}
	if (
		params.direction !== undefined &&
		!LayoutDirections.includes(params.direction)
	) {
		throw new DocOperationError(
			`direction must be one of ${LayoutDirections.join(" / ")}, got ${String(params.direction)}`,
		);
	}
};

/**
 * Every connector in the document whose both ends sit on placed objects, wherever
 * the connector itself lives, self loops included.
 */
const collectConnectors = (
	doc: CanvasDoc,
	nodeIds: ReadonlySet<string>,
	definitions: DocDefinitions,
): ConnectorDoc[] => {
	const connectors: ConnectorDoc[] = [];
	visitObjects(
		doc.root,
		(object) => {
			if (!isConnectorObject(object)) {
				return;
			}
			const connector = object as unknown as ConnectorDoc;
			const sourceId = readOwnerId(connector.source);
			const targetId = readOwnerId(connector.target);
			if (
				sourceId === undefined ||
				targetId === undefined ||
				!nodeIds.has(sourceId) ||
				!nodeIds.has(targetId)
			) {
				return;
			}
			connectors.push(connector);
		},
		definitions,
	);
	return connectors;
};

/**
 * The graph as the layout takes it, built from the placements and the connectors
 * between them; each node carries the stretch of its sides its outline reaches along,
 * the stretch its anchor region covers, and what it draws past its box.
 */
const buildGraph = (
	nodes: readonly PlacedNode[],
	containers: readonly PlacedContainer[],
	connectors: readonly ConnectorDoc[],
	placesOf: LayoutConnectPlacesReader,
	definitions: DocDefinitions,
): {
	nodes: LayoutGraphNode[];
	containers: LayoutGraphContainer[];
	edges: LayoutGraphEdge[];
} => ({
	nodes: nodes.map(({ object, bounds, parentId }) => {
		const shape = resolveLayoutAnchorShape(object, bounds, definitions);
		const visualMargin = readLayoutVisualMargin(object, bounds, definitions);
		return {
			id: object.id,
			width: bounds.width,
			height: bounds.height,
			...(parentId !== undefined ? { parentId } : {}),
			...readLayoutNodeAnchorFields(object, shape),
			...(visualMargin !== undefined ? { visualMargin } : {}),
		};
	}),
	containers: containers.map(({ object, parentId, isShape, titleHeight }) => ({
		id: object.id,
		...(parentId !== undefined ? { parentId } : {}),
		isShape,
		titleHeight,
	})),
	edges: connectors.map((connector) =>
		buildConnectorGraphEdge(connector, placesOf, definitions),
	),
});

/**
 * Move every node, and every container shape, to where the layout put it. Every
 * coordinate written lands on a whole pixel, the nodes' as well as the corners', so a
 * route's straight stretches stay straight. A container shape takes the box the layout
 * drew around its members, resized when its geometry is a rect's and moved whole
 * otherwise; a group has no box of its own and simply follows its children.
 *
 * @param origin - Offset from the layout's coordinates to the canvas's, which puts the
 *   laid-out boxes' top-left on the one they occupied together
 */
const writePlacements = (
	laidOut: LayeredLayoutResult,
	nodes: readonly PlacedNode[],
	containerShapes: readonly PlacedContainer[],
	origin: { x: number; y: number },
	definitions: DocDefinitions,
): void => {
	const placedById = new Map(
		[...nodes, ...containerShapes].map((placed) => [placed.object.id, placed]),
	);
	for (const { id, bounds } of laidOut.nodes) {
		const { object, bounds: before } = placedById.get(id) as PlacedNode;
		translateObject(
			object,
			Math.round(origin.x + bounds.x) - before.x,
			Math.round(origin.y + bounds.y) - before.y,
			definitions,
		);
	}
	for (const { id, bounds } of laidOut.containers) {
		const placed = placedById.get(id);
		if (placed === undefined) {
			continue;
		}
		const { object, bounds: before } = placed;
		if (definitions.get(object.type)?.features.geometry === "rect") {
			object.x = Math.round(origin.x + bounds.x);
			object.y = Math.round(origin.y + bounds.y);
			object.width = Math.round(bounds.width);
			object.height = Math.round(bounds.height);
		} else {
			translateObject(
				object,
				Math.round(origin.x + bounds.x) - before.x,
				Math.round(origin.y + bounds.y) - before.y,
				definitions,
			);
		}
	}
};

/** A connector's new ends, resolved before anything is written, and whether its route is the layout's to write. */
type ConnectorWrite = {
	connector: ConnectorDoc;
	laidOutEdge: LaidOutEdge;
	source: ConnectorDoc["source"];
	target: ConnectorDoc["target"];
	/** See isLayoutRouteWritten. */
	keepsRoute: boolean;
};

/**
 * Give every edge its new ends and route. The ends are resolved first, so an anchor
 * that cannot be stored leaves the document untouched. An end is
 * written as a ratio of its owner's anchor region, where the layout chose it as one
 * of the box; one on a declared connect point goes to its place's point on the side the
 * layout chose (buildPlaceEndpoint).
 *
 * @returns The connectors written, in the layout's order
 */
const writeRoutes = (
	doc: CanvasDoc,
	laidOutEdges: readonly LaidOutEdge[],
	connectorById: ReadonlyMap<string, ConnectorDoc>,
	isRouteWritten: (connectorId: string) => boolean,
	nodes: readonly PlacedNode[],
	origin: { x: number; y: number },
	placesOf: LayoutConnectPlacesReader,
	definitions: DocDefinitions,
): ConnectorDoc[] => {
	const nodeIds = new Set(nodes.map(({ object }) => object.id));
	const locatedOwners = locateObjects(doc, nodeIds, definitions);
	const placedById = new Map(
		nodes.map((placed) => [placed.object.id, placed] as const),
	);
	const resolveEnd = (
		end: ConnectorDoc["source"],
		anchor: LaidOutEdge["source"],
	): ConnectorDoc["source"] => {
		if (isOnDeclaredConnectPoint(end)) {
			return buildPlaceEndpoint(
				locatedOwners,
				end,
				anchor.side,
				placesOf,
				definitions,
			);
		}
		const ownerId = readOwnerId(end) as string;
		const { object, bounds } = placedById.get(ownerId) as PlacedNode;
		return buildRoutedEndpoint(
			locatedOwners,
			ownerId,
			anchor,
			resolveLayoutAnchorShape(object, bounds, definitions),
			definitions,
		);
	};
	const writes: ConnectorWrite[] = laidOutEdges.map((laidOutEdge) => {
		const connector = connectorById.get(laidOutEdge.id) as ConnectorDoc;
		return {
			connector,
			laidOutEdge,
			keepsRoute: isRouteWritten(connector.id),
			source: resolveEnd(connector.source, laidOutEdge.source),
			target: resolveEnd(connector.target, laidOutEdge.target),
		};
	});
	for (const { connector, source, target, keepsRoute, laidOutEdge } of writes) {
		writeRoutedConnector(
			connector,
			source,
			target,
			keepsRoute
				? laidOutEdge.points.map(({ x, y }) => ({
						x: Math.round(origin.x + x),
						y: Math.round(origin.y + y),
					}))
				: [],
			keepsRoute ? laidOutEdge : undefined,
		);
	}
	return writes.map(({ connector }) => connector);
};

/**
 * Redraw every connector with an end on a container shape: no edge of the graph, it
 * is re-anchored between the facing sides of where the container and its other end
 * ended up, clear of the ends already on those sides, its route left to the engine.
 * An end on a declared connect point goes to its place's point on that side, or stays
 * where there is none (buildPlaceEndpoint).
 *
 * @param written - The connectors writeRoutes handled, whose ends are the ones to keep clear of
 * @returns The ids of the connectors redrawn
 */
const redrawContainerConnectors = (
	doc: CanvasDoc,
	nodes: readonly PlacedNode[],
	containerShapes: readonly PlacedContainer[],
	written: readonly ConnectorDoc[],
	placesOf: LayoutConnectPlacesReader,
	definitions: DocDefinitions,
): string[] => {
	const containerShapeIds = new Set(
		containerShapes.map(({ object }) => object.id),
	);
	const placedById = new Map(
		[...nodes, ...containerShapes].map(
			({ object }) => [object.id, object] as const,
		),
	);
	const boxOf = (id: string): Rect | undefined => {
		const object = placedById.get(id);
		return object === undefined
			? undefined
			: requireObjectBounds(object, definitions);
	};
	// Read on the boxes as the placements left them: a container shape was resized.
	const shapeOf = (id: string, box: Rect): EdgeAnchorOutlineShape =>
		resolveLayoutAnchorShape(
			placedById.get(id) as ObjectRecord,
			box,
			definitions,
		);
	const locatedOwners = locateObjects(
		doc,
		new Set(placedById.keys()),
		definitions,
	);
	// The ends are stored as ratios of the anchor region; the free spots are found on the box.
	const writtenEnds: TakenEnd[] = listEdgeAnchoredEnds(written).map((end) => {
		const box = boxOf(end.ownerId);
		return box === undefined
			? end
			: toBoxSidePosition(end, shapeOf(end.ownerId, box));
	});
	const takenEnds = createTakenEnds(writtenEnds);
	const placeEnd = (
		ownerId: string,
		side: LayoutSide,
		box: Rect,
	): LayoutEdgeAnchor => {
		const object = placedById.get(ownerId) as ObjectRecord;
		const shape = shapeOf(ownerId, box);
		return toAnchorRegionSidePosition(
			takenEnds.place(
				ownerId,
				side,
				box,
				readLayoutAnchorRanges(object, shape)?.[side],
				readLayoutAnchorBodyRanges(shape)?.[side],
			),
			shape,
		);
	};
	const redrawEnd = (
		end: ConnectorDoc["source"],
		ownerId: string,
		side: LayoutSide,
		box: Rect,
	): ConnectorDoc["source"] =>
		isOnDeclaredConnectPoint(end)
			? buildPlaceEndpoint(locatedOwners, end, side, placesOf, definitions)
			: buildEndpoint(
					locatedOwners,
					ownerId,
					placeEnd(ownerId, side, box),
					definitions,
				);
	const redrawnIds: string[] = [];
	visitObjects(
		doc.root,
		(object) => {
			if (!isConnectorObject(object)) {
				return;
			}
			const connector = object as unknown as ConnectorDoc;
			const sourceId = readOwnerId(connector.source);
			const targetId = readOwnerId(connector.target);
			if (
				sourceId === undefined ||
				targetId === undefined ||
				!(containerShapeIds.has(sourceId) || containerShapeIds.has(targetId))
			) {
				return;
			}
			const sourceBox = boxOf(sourceId);
			const targetBox = boxOf(targetId);
			if (sourceBox === undefined || targetBox === undefined) {
				return;
			}
			const sides = calcFacingSides(sourceBox, targetBox);
			connector.source = redrawEnd(
				connector.source,
				sourceId,
				sides.source.side,
				sourceBox,
			);
			connector.target = redrawEnd(
				connector.target,
				targetId,
				sides.target.side,
				targetBox,
			);
			writeDocPoints(connector, [], ConnectorFeatures);
			writeRoutingAfterReroute(connector);
			redrawnIds.push(connector.id);
		},
		definitions,
	);
	return redrawnIds;
};

/**
 * Arrange objects as a layered graph, mutating `doc` in place: the connectors between
 * them decide the ranks (a source sits above, or left of, its targets), nodes of one rank
 * are ordered to reduce crossings, the flow's longest way is put on one line across the
 * ranks, and every connector between two placed objects is
 * re-anchored onto the sides that now face each other (an edge anchor, placed toward where
 * the connector goes so several on one side fan out, and kept where the owner's outline
 * reaches along the side), with a right-angled route around the
 * objects in between written as its corners (none when it runs straight). A labelled
 * connector gets room for its label, which is moved onto the line at that spot. A shape
 * hanging a caption below its box (`features.text: "label"`) takes the caption's room
 * as well; a connector whose route runs through its own end's caption is moved to just
 * beneath that shape in the stacking order, so the caption reads over the line. An object
 * no connector joins to another placed one goes in the first ranks, or in a row beside the
 * rest where it would spread them apart and that takes less room (see
 * computeLayeredLayout). The arrangement keeps the top-left corner the objects' boxes occupied together, so the
 * drawing stays where it was.
 *
 * @param doc - Mutated in place
 * @param ids - Objects to place; omitted means every top-level object the build can
 *   measure. Connectors among them are skipped (they follow their ends), and an object
 *   named together with a group it sits in counts once. A group is a container around its
 *   children, and a shape whose type declares `layoutContainer` (a VPC, a subsystem
 *   boundary) is a container around the objects lying inside it when the call is made,
 *   so to lay out a container shape's contents name the contents as well: members are laid
 *   out inside their container, and a container shape is moved and resized to the box the
 *   layout draws around them; one holding nothing is placed as a box of its own. A
 *   connector with an end on a container shape is no edge of the graph, but is redrawn
 *   between the facing sides afterwards. An end on a connect point the owner's type
 *   declares keeps its place and may change its side: one on an ER entity's column goes
 *   to whichever of the column's two points the route comes out best from, clear of the
 *   arrowheads of the other connectors with such an end where there is room. Where the
 *   type names no such place (`layoutConnectPlaces`; a brace's tip), or the owner is
 *   rotated or flipped, the end stays, and that connector's route is left to the engine,
 *   as is a self loop's, and that of a connector given no route
 *   ({@link LayoutObjectsResult.unroutedConnectorIds}), whose ends both stay. No straight
 *   line is sought along a connector with an end on a declared point
 * @param params - Direction and gaps; see {@link LayoutObjectsParams}
 * @param definitions - Type table `features.geometry`, `layoutContainer` (and the title band
 *   it answers for each object), the offered connect points, the places they belong to and
 *   the `outline` / `anchorRegion` an end is kept on are read from
 * @returns Which objects moved, which containers were sized around them, which
 *   connectors were re-anchored or rerouted, which were given no route, and which were
 *   moved in the stacking order
 * @throws {@link DocOperationError} for a spacing that is not a finite number of 0 or
 *   more, a direction outside `LayoutDirections`, fewer than 2 placeable objects, an id
 *   that is missing, or a named object with no position of its own — before anything is
 *   moved
 */
export const layoutObjects = (
	doc: CanvasDoc,
	ids: readonly string[] | undefined,
	params: LayoutObjectsParams,
	definitions: DocDefinitions,
): LayoutObjectsResult => {
	requireLayoutParams(params);
	const candidates: ObjectRecord[] =
		ids === undefined
			? (doc.root as ObjectRecord[])
			: requireObjects(doc, [...new Set(ids)], definitions).map(
					({ object }) => object,
				);
	const { nodes, containers } = collectPlacements(
		candidates,
		definitions,
		ids === undefined,
	);
	if (nodes.length < 2) {
		throw new DocOperationError(
			`layout needs at least 2 objects to place, got ${nodes.length}`,
		);
	}
	const nodeIds = new Set(nodes.map(({ object }) => object.id));
	const connectors = collectConnectors(doc, nodeIds, definitions);

	// A rotated or flipped shape is laid out by its untransformed box, which is not where
	// its connect points stand, so the ends on them stay.
	const placesOf = createConnectPlacesReader(
		[...nodes, ...containers]
			.map(({ object }) => object)
			.filter((object) => !isTransformed(object)),
		definitions,
	);
	const graph = buildGraph(
		nodes,
		containers,
		connectors,
		placesOf,
		definitions,
	);
	const connectorById = new Map(
		connectors.map((connector) => [connector.id, connector] as const),
	);
	const routeWrittenIds = new Set(
		graph.edges
			.filter((edge) =>
				isLayoutRouteWritten(connectorById.get(edge.id)?.routing, edge),
			)
			.map(({ id }) => id),
	);
	const isRouteWritten = (connectorId: string): boolean =>
		routeWrittenIds.has(connectorId);
	const treeOrderIds = listObjectIdsInTreeOrder(doc, definitions);
	const laidOut = computeLayeredLayout(
		graph.nodes,
		sortEdgesByEndOrder(graph.edges, treeOrderIds),
		params,
		graph.containers,
	);

	const containerShapes = containers.filter(({ isShape }) => isShape);
	const beforeBoxes = [...nodes, ...containerShapes].map(
		({ bounds }) => bounds,
	);
	// The same boxes as laid out: a group has none of its own, so the laid-out drawing
	// can start at its padding rather than at (0, 0).
	const containerShapeIds = new Set(
		containerShapes.map(({ object }) => object.id),
	);
	const laidOutBoxes = [
		...laidOut.nodes,
		...laidOut.containers.filter(({ id }) => containerShapeIds.has(id)),
	].map(({ bounds }) => bounds);
	// Neither list is empty: the layout was refused above for fewer than 2 nodes.
	const beforeBounds = unionBounds(beforeBoxes) as Rect;
	const laidOutBounds = unionBounds(laidOutBoxes) as Rect;
	const origin = {
		x: beforeBounds.x - laidOutBounds.x,
		y: beforeBounds.y - laidOutBounds.y,
	};
	// The routes' ends are resolved before any write (see writeRoutes), and come first
	// so a failure leaves the nodes where they were as well.
	const written = writeRoutes(
		doc,
		laidOut.edges,
		connectorById,
		isRouteWritten,
		nodes,
		origin,
		placesOf,
		definitions,
	);
	writePlacements(laidOut, nodes, containerShapes, origin, definitions);
	// A self loop, or a line the layout gave no route, keeps its ends; its stored corners
	// belong to where the owners were.
	const unrouted = laidOut.unroutedEdgeIds.map(
		(id) => connectorById.get(id) as ConnectorDoc,
	);
	for (const connector of unrouted) {
		writeDocPoints(connector, [], ConnectorFeatures);
		writeRoutingAfterReroute(connector);
	}
	const redrawnIds = redrawContainerConnectors(
		doc,
		nodes,
		containerShapes,
		written,
		placesOf,
		definitions,
	);
	const restackedConnectorIds = restackConnectorsUnderLabelTexts(
		doc,
		laidOut.edges,
		graph.edges,
		graph.nodes,
		isRouteWritten,
		definitions,
	);

	return {
		nodeIds: nodes.map(({ object }) => object.id),
		containerIds: containers.map(({ object }) => object.id),
		connectorIds: [
			...written.map(({ id }) => id),
			...unrouted.filter(isSelfLoopConnector).map(({ id }) => id),
			...redrawnIds,
		],
		unroutedConnectorIds: unrouted
			.filter((connector) => !isSelfLoopConnector(connector))
			.map(({ id }) => id),
		restackedConnectorIds,
	};
};
