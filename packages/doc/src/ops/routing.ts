import { doRectsOverlap, type Rect } from "@jiscribe/geometry";
import {
	type RoutableEdge,
	type RoutableNode,
	type RoutedEdge,
	routeEdgesAroundNodes,
} from "@jiscribe/layout";

import { createConnectPlacesReader } from "./utils/connectPlaces";
import {
	readLayoutNodeAnchorFields,
	resolveLayoutAnchorShape,
} from "./utils/layoutAnchorShapes";
import { readOwnerId } from "./utils/layoutConnectorEnds";
import {
	readLayoutVisualMargin,
	readLocalLabelTextRegion,
} from "./utils/layoutLabelTextMeasures";
import { restackConnectorsUnderLabelTexts } from "./utils/layoutLabelTextRestack";
import { collectPlacements } from "./utils/layoutPlacements";
import {
	listObjectIdsInTreeOrder,
	locateObjects,
	requireObjects,
	visitObjects,
} from "./utils/objectAccess";
import { calcWorldBoundsOfLocalRect } from "./utils/objectGeometry";
import { toStoredRouteCorners } from "./utils/routeCorners";
import {
	buildConnectorGraphEdge,
	buildRoutedEndpoint,
	buildTurnedEndpoint,
	writeRoutedConnector,
} from "./utils/routedConnectors";
import { isTransformed } from "./utils/transformFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import { type ObjectRecord } from "../model/objects/base/ObjectRecord";
import type { ConnectorDoc } from "../model/objects/connector/ConnectorDoc";
import { GroupFeatures } from "../model/objects/primitives/GroupDoc";
import { isOnDeclaredConnectPoint } from "../model/objects/types/EndpointRef";
import { type DocDefinitions } from "../plugin/DocDefinitions";
import type { EdgeAnchorOutlineShape } from "../rules/connector/calcEdgeAnchorOutlineRange";
import { isConnectorObject } from "../rules/connector/isConnectorObject";
import {
	type LayoutConnectPlacesReader,
	isLayoutEndKept,
} from "../rules/connector/layoutConnectPlaces";
import { isRouterPathDrawnAfterReroute } from "../rules/connector/routingAfterReroute";
import { getObjectBounds } from "../rules/geometry/objectBounds";
import { sortEdgesByEndOrder } from "../rules/stacking/sortEdgesByEndOrder";
import { readChildren } from "../rules/tree/readChildren";

/**
 * Why routeConnectors left a connector as it was, in the order it asks:
 * - `freeEnd`: an end attached to no shape, or to an id the document does not hold
 * - `selfLoop`: both ends on one shape
 * - `declaredConnectPoint`: an end on a connect point its owner's type declares and gives
 *   no other side (a brace's tip; see `ObjectDocDefinition.layoutConnectPlaces`), which
 *   the type, not a side, places
 * - `transformedEnd`: an end on a shape that is rotated or flipped
 * - `unmeasurableEnd`: an end on an object with no box to route around (a group, an
 *   unknown type)
 * - `containerEnd`: an end on a shape whose type declares `container`, the other end's
 *   box overlapping it (a shape inside it, a container around it)
 * - `overlappingEnds`: the two ends' boxes overlap
 * - `unroutable`: no way found between them
 */
export const ConnectorRouteKeptReasons = [
	"freeEnd",
	"selfLoop",
	"declaredConnectPoint",
	"transformedEnd",
	"unmeasurableEnd",
	"containerEnd",
	"overlappingEnds",
	"unroutable",
] as const;

export type ConnectorRouteKeptReason =
	(typeof ConnectorRouteKeptReasons)[number];

export type RouteConnectorsResult = {
	/** Ids of the connectors whose ends and corners were rewritten, in the order they were routed. */
	connectorIds: string[];
	/**
	 * Ids of the connectors left as they were, by reason (see
	 * {@link ConnectorRouteKeptReasons}), each in the document's tree order; a reason
	 * no connector had is absent.
	 */
	keptConnectorIdsByReason: Partial<Record<ConnectorRouteKeptReason, string[]>>;
	/**
	 * Ids of the connectors moved back in the stacking order, each to just beneath a
	 * shape whose caption it runs under (see restackConnectorsUnderLabelTexts), each parent's in the
	 * order they stood before.
	 */
	restackedConnectorIds: string[];
};

/** A shape a route may end on or must go around, as the routing measures it. */
type SceneShape = {
	object: ObjectRecord;
	/** Its untransformed box. */
	bounds: Rect;
	isTransformed: boolean;
	node: RoutableNode;
};

/**
 * Everything the routes go around (the shapes, and the containers' title bands and
 * frames) and the container shapes a route may end on.
 */
type RoutingScene = {
	shapeById: Map<string, SceneShape>;
	/** The container shapes with a box, which a route may end on but goes around nothing of. */
	containerById: Map<string, SceneShape>;
	containerIds: Set<string>;
	titleBands: Rect[];
	frames: Rect[];
};

/**
 * Every object a route goes around, wherever it sits in the tree: each shape with a
 * box, as the box it fills once turned (and its caption, likewise), and each container
 * shape's title band and frame. A container shape with a box is recorded apart
 * (`containerById`) as a hollow node a route may end on and never goes around. A
 * connector and a group are nothing here.
 */
const collectRoutingScene = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): RoutingScene => {
	const scene: RoutingScene = {
		shapeById: new Map(),
		containerById: new Map(),
		containerIds: new Set(),
		titleBands: [],
		frames: [],
	};
	visitObjects(
		doc.root,
		(object) => {
			if (
				isConnectorObject(object) ||
				object.type === GroupFeatures.type ||
				scene.shapeById.has(object.id)
			) {
				return;
			}
			const bounds = getObjectBounds(object, definitions);
			const container = definitions.get(object.type)?.layoutContainer;
			if (container !== undefined) {
				scene.containerIds.add(object.id);
				if (bounds === null) {
					return;
				}
				scene.frames.push(bounds);
				scene.containerById.set(object.id, {
					object,
					bounds,
					isTransformed: isTransformed(object),
					node: { id: object.id, bounds, isHollow: true },
				});
				const { titleHeight } = container(object);
				if (Number.isFinite(titleHeight) && titleHeight > 0) {
					scene.titleBands.push({
						...bounds,
						height: Math.min(titleHeight, bounds.height),
					});
				}
				return;
			}
			if (bounds === null) {
				return;
			}
			const transformed = isTransformed(object);
			const centre = {
				x: bounds.x + bounds.width / 2,
				y: bounds.y + bounds.height / 2,
			};
			const localLabel = readLocalLabelTextRegion(object, bounds, definitions);
			const labelBounds =
				localLabel === undefined
					? undefined
					: calcWorldBoundsOfLocalRect(localLabel, centre, object);
			scene.shapeById.set(object.id, {
				object,
				bounds,
				isTransformed: transformed,
				node: {
					id: object.id,
					bounds: transformed
						? calcWorldBoundsOfLocalRect(
								{
									x: -bounds.width / 2,
									y: -bounds.height / 2,
									width: bounds.width,
									height: bounds.height,
								},
								centre,
								object,
							)
						: bounds,
					...(labelBounds !== undefined ? { labelBounds } : {}),
				},
			});
		},
		definitions,
	);
	return scene;
};

/**
 * The shapes a list of ids stands for, when it names shapes: each one named, a group's
 * descendants, and the shapes at a container shape's own level lying inside it (as
 * collectPlacements decides it).
 */
const collectNamedShapeIds = (
	doc: CanvasDoc,
	ids: readonly string[],
	definitions: DocDefinitions,
): { shapeIds: Set<string>; connectorIds: Set<string> } => {
	const shapeIds = new Set<string>();
	const connectorIds = new Set<string>();
	for (const { object, siblings } of requireObjects(
		doc,
		[...new Set(ids)],
		definitions,
	)) {
		if (isConnectorObject(object)) {
			connectorIds.add(object.id);
			continue;
		}
		shapeIds.add(object.id);
		if (object.type === GroupFeatures.type) {
			visitObjects(
				readChildren(object, definitions),
				({ id }) => {
					shapeIds.add(id);
				},
				definitions,
			);
			continue;
		}
		if (definitions.get(object.type)?.layoutContainer === undefined) {
			continue;
		}
		const { nodes, containers } = collectPlacements(
			siblings as ObjectRecord[],
			definitions,
			true,
		);
		const parentIdById = new Map(
			[...nodes, ...containers].map(
				({ object: placed, parentId }) => [placed.id, parentId] as const,
			),
		);
		const isMember = (id: string): boolean => {
			for (
				let parentId = parentIdById.get(id);
				parentId !== undefined;
				parentId = parentIdById.get(parentId)
			) {
				if (parentId === object.id) {
					return true;
				}
			}
			return false;
		};
		for (const { object: placed } of [...nodes, ...containers]) {
			if (isMember(placed.id)) {
				shapeIds.add(placed.id);
				visitObjects(
					readChildren(placed, definitions),
					({ id }) => {
						shapeIds.add(id);
					},
					definitions,
				);
			}
		}
	}
	return { shapeIds, connectorIds };
};

/** The connectors `ids` asks for, in tree order (see routeConnectors). */
const selectConnectors = (
	doc: CanvasDoc,
	ids: readonly string[] | undefined,
	definitions: DocDefinitions,
): ConnectorDoc[] => {
	const named =
		ids === undefined ? undefined : collectNamedShapeIds(doc, ids, definitions);
	const connectors: ConnectorDoc[] = [];
	visitObjects(
		doc.root,
		(object) => {
			if (!isConnectorObject(object)) {
				return;
			}
			const connector = object as unknown as ConnectorDoc;
			if (named === undefined || named.connectorIds.has(connector.id)) {
				connectors.push(connector);
				return;
			}
			const sourceId = readOwnerId(connector.source);
			const targetId = readOwnerId(connector.target);
			if (
				sourceId !== undefined &&
				targetId !== undefined &&
				named.shapeIds.has(sourceId) &&
				named.shapeIds.has(targetId)
			) {
				connectors.push(connector);
			}
		},
		definitions,
	);
	return connectors;
};

/** The shape or container shape an end sits on, as the scene measures it. */
const findEndShape = (
	scene: RoutingScene,
	ownerId: string,
): SceneShape | undefined =>
	scene.shapeById.get(ownerId) ?? scene.containerById.get(ownerId);

/** Why the connector is left as it is, or undefined when it is to be routed. */
const readKeptReason = (
	connector: ConnectorDoc,
	scene: RoutingScene,
	objectIds: ReadonlySet<string>,
	placesOf: LayoutConnectPlacesReader,
): ConnectorRouteKeptReason | undefined => {
	const sourceId = readOwnerId(connector.source);
	const targetId = readOwnerId(connector.target);
	if (
		sourceId === undefined ||
		targetId === undefined ||
		!objectIds.has(sourceId) ||
		!objectIds.has(targetId)
	) {
		return "freeEnd";
	}
	if (sourceId === targetId) {
		return "selfLoop";
	}
	if (
		isLayoutEndKept(connector.source, placesOf) ||
		isLayoutEndKept(connector.target, placesOf)
	) {
		return "declaredConnectPoint";
	}
	const source = findEndShape(scene, sourceId);
	const target = findEndShape(scene, targetId);
	if (source?.isTransformed === true || target?.isTransformed === true) {
		return "transformedEnd";
	}
	if (source === undefined || target === undefined) {
		return "unmeasurableEnd";
	}
	if (!doRectsOverlap(source.bounds, target.bounds)) {
		return undefined;
	}
	return scene.containerIds.has(sourceId) || scene.containerIds.has(targetId)
		? "containerEnd"
		: "overlappingEnds";
};

/**
 * Redraw connectors between shapes that stay where they stand, mutating `doc` in
 * place: each one's ends are moved to the sides and spots that give it the cheapest
 * right-angled route around every other shape, caption and container title band in
 * the document (routeEdgesAroundNodes), and its corners are written as `points`
 * (none when it runs straight); `routing` is dropped unless its corners were rounded
 * or the line is curved (see routingAfterReroute). A curved line takes only its new
 * ends: its vertices are emptied, its label stays where it was, and it is drawn as a
 * curve between the new ends, the route only standing in for where it runs when the
 * lines after it keep off it. An end on a place its owner's type declares (an ER
 * entity's column; see `ObjectDocDefinition.layoutConnectPlaces`) keeps the place and
 * takes whichever of its points the route comes out cheapest from, and no other route
 * is run across its arrowhead where there is room beside it. An end on a container shape
 * sits on a side of the container's box and leaves outward, the route keeping out of the
 * container (`RoutableNode.isHollow`). The routes are drawn one by one in the order
 * of their ends in the stacking order (sortEdgesByEndOrder), each keeping off the ones
 * drawn before it in this call, and each one that a later route runs along or
 * crosses is then drawn again against all the others drawn in this call; the
 * connectors not redrawn are not kept off, but for the arrowheads of a self loop asked
 * for whose ends are on such places. A label is moved (its `position` and
 * `offset`) to where it covers as little of any shape, and as few of the other labels
 * and of the lines redrawn in the same call, as it can; the connectors not redrawn,
 * and their labels, are not taken into account. A
 * connector whose route runs under its own end's caption is moved to just beneath
 * that shape in the stacking order, as layoutObjects does. Nothing follows a shape
 * moved afterwards: run it again.
 *
 * @param doc - Mutated in place
 * @param ids - What to redraw; omitted, every connector in the document. A connector
 *   named is redrawn; a shape named stands for itself, a group for every object in it,
 *   and a container shape for itself and the shapes at its own level lying inside it,
 *   and every connector joining two shapes so named is redrawn. Every id must exist
 * @param definitions - Type table the boxes, `layoutContainer` (the title band), the
 *   captions of `features.text: "label"` types, the declared connect points' places and
 *   the `outline` / `anchorRegion` an end is kept on are read from
 * @returns Which connectors were redrawn, which were left as they were and why, and
 *   which were moved in the stacking order
 * @throws {@link DocOperationError} for an id that is missing, before anything is
 *   written
 */
export const routeConnectors = (
	doc: CanvasDoc,
	ids: readonly string[] | undefined,
	definitions: DocDefinitions,
): RouteConnectorsResult => {
	const connectors = selectConnectors(doc, ids, definitions);
	const scene = collectRoutingScene(doc, definitions);
	const treeOrderIds = listObjectIdsInTreeOrder(doc, definitions);
	const objectIds = new Set(treeOrderIds);

	const keptConnectorIdsByReason: RouteConnectorsResult["keptConnectorIdsByReason"] =
		{};
	const keep = (
		connectorId: string,
		reason: ConnectorRouteKeptReason,
	): void => {
		(keptConnectorIdsByReason[reason] ??= []).push(connectorId);
	};
	const placesOf = createConnectPlacesReader(
		[...scene.shapeById.values(), ...scene.containerById.values()].map(
			({ object }) => object,
		),
		definitions,
	);
	const connectorById = new Map<string, ConnectorDoc>();
	const edges: RoutableEdge[] = [];
	// Told to the router, which draws none, for the arrowheads at their ends to be kept off.
	const selfLoops: RoutableEdge[] = [];
	for (const connector of connectors) {
		const reason = readKeptReason(connector, scene, objectIds, placesOf);
		if (reason !== undefined) {
			keep(connector.id, reason);
			const loopOwner =
				reason === "selfLoop"
					? scene.shapeById.get(readOwnerId(connector.source) as string)
					: undefined;
			if (loopOwner?.isTransformed === false) {
				selfLoops.push(
					buildConnectorGraphEdge(connector, placesOf, definitions),
				);
			}
			continue;
		}
		connectorById.set(connector.id, connector);
		edges.push(buildConnectorGraphEdge(connector, placesOf, definitions));
	}
	const endShapeIds = new Set(
		edges.flatMap(({ sourceId, targetId }) => [sourceId, targetId]),
	);
	// A container shape is a node only where a connector ends on it.
	const sceneShapes = [
		...scene.shapeById.values(),
		...[...scene.containerById.values()].filter(({ object }) =>
			endShapeIds.has(object.id),
		),
	];
	const anchorShapeById = new Map(
		sceneShapes
			.filter(({ object }) => endShapeIds.has(object.id))
			.map(
				({ object, bounds }) =>
					[
						object.id,
						resolveLayoutAnchorShape(object, bounds, definitions),
					] as const,
			),
	);
	const nodes = sceneShapes.map(({ object, node }): RoutableNode => {
		const shape = anchorShapeById.get(object.id);
		return shape === undefined
			? node
			: { ...node, ...readLayoutNodeAnchorFields(object, shape) };
	});
	const sortedEdges = sortEdgesByEndOrder(edges, treeOrderIds);
	const routed = routeEdgesAroundNodes(nodes, [...sortedEdges, ...selfLoops], {
		obstacles: scene.titleBands,
		borders: scene.frames,
	});
	const unroutedIds = new Set(routed.unroutedEdgeIds);
	for (const { id } of edges) {
		if (unroutedIds.has(id)) {
			keep(id, "unroutable");
		}
	}

	// Every end is resolved before anything is written, so an anchor that cannot be
	// stored leaves the document untouched.
	const locatedOwners = locateObjects(doc, endShapeIds, definitions);
	const toEndpoint = (
		end: ConnectorDoc["source"],
		anchor: RoutedEdge["source"],
	): ConnectorDoc["source"] => {
		if (isOnDeclaredConnectPoint(end)) {
			return buildTurnedEndpoint(
				locatedOwners,
				end,
				anchor.side,
				placesOf,
				definitions,
			);
		}
		const ownerId = readOwnerId(end) as string;
		return buildRoutedEndpoint(
			locatedOwners,
			ownerId,
			anchor,
			anchorShapeById.get(ownerId) as EdgeAnchorOutlineShape,
			definitions,
		);
	};
	const writes = routed.edges.map((routedEdge) => {
		const connector = connectorById.get(routedEdge.id) as ConnectorDoc;
		return {
			connector,
			source: toEndpoint(connector.source, routedEdge.source),
			target: toEndpoint(connector.target, routedEdge.target),
			points: toStoredRouteCorners(
				routedEdge.points,
				routedEdge.source.side,
				routedEdge.target.side,
			),
			routedEdge,
		};
	});
	for (const { connector, source, target, points, routedEdge } of writes) {
		writeRoutedConnector(connector, source, target, points, routedEdge);
	}

	const restackedConnectorIds = restackConnectorsUnderLabelTexts(
		doc,
		routed.edges,
		edges,
		[...endShapeIds].map((id) => {
			const { object, bounds } = findEndShape(scene, id) as SceneShape;
			return {
				id,
				visualMargin: readLayoutVisualMargin(object, bounds, definitions),
			};
		}),
		(connectorId) =>
			isRouterPathDrawnAfterReroute(connectorById.get(connectorId)?.routing),
		definitions,
	);

	return {
		connectorIds: routed.edges.map(({ id }) => id),
		keptConnectorIdsByReason,
		restackedConnectorIds,
	};
};
