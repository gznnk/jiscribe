import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import {
	type OwnedEndpointRef,
	isOnDeclaredConnectPoint,
} from "@jiscribe/doc/model/objects/types/EndpointRef";
import { BODY_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/types/text/TextSlot";
import {
	type EdgeAnchorOutlineShape,
	calcEdgeAnchorOutlineRanges,
} from "@jiscribe/doc/rules/connector/calcEdgeAnchorOutlineRange";
import {
	calcAnchorRegionBodyRanges,
	toAnchorRegionSidePosition,
	toBoxSidePosition,
} from "@jiscribe/doc/rules/connector/convertEdgeAnchorRatio";
import { listEdgeAnchoredEnds } from "@jiscribe/doc/rules/connector/listEdgeAnchoredEnds";
import {
	isLayoutRouteWritten,
	routingAfterReroute,
} from "@jiscribe/doc/rules/connector/routingAfterReroute";
import {
	type ConnectorUnderLabelText,
	calcLabelTextLayoutMargin,
	listConnectorsUnderLabelText,
} from "@jiscribe/doc/rules/text/label/calcLabelTextLayoutMargin";
import { isFrame, isTransformedFrame } from "@jiscribe/geometry";
import type { Frame, Point, Rect, TransformedFrame } from "@jiscribe/geometry";
import {
	type LayoutDirection,
	type LayoutEdgeAnchor,
	type LayoutGraphNode,
	type LayoutVisualMargin,
	type TakenEnd,
	calcFacingSides,
	computeLayeredLayout,
	createTakenEnds,
} from "@jiscribe/layout";

import { measureObjectBounds } from "./measureObjectBounds";
import {
	type LayoutScopeGraph,
	collectConnectorsInTreeOrder,
} from "./resolveLayoutScope";
import { restackUnderLabelTexts } from "./restackUnderLabelTexts";
import { readCachedObjectOutline } from "../../../../rendering/objects/connector/geometry/endpoints/readCachedObjectOutline";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { isTextStyleState } from "../../../../states/objects/base/TextStyleState";
import {
	type ConnectorState,
	hasConnectorLabelText,
	isConnectorState,
	readConnectorLabel,
} from "../../../../states/objects/connector/ConnectorState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { moveObjectTree } from "../../../utils/moveObjectTree";

const toEdgeEndpoint = (
	ownerId: string,
	{ side, t }: LayoutEdgeAnchor,
): OwnedEndpointRef => ({
	owner: { id: ownerId },
	anchor: { kind: "edge", side, t },
});

/**
 * The object's outline and anchor region as its type declares them, on its
 * untransformed box, as the doc layer's layout reads them from the doc; undefined
 * for an object with no frame, whose ends the layout leaves as ratios of the box.
 */
const resolveAnchorShape = (
	object: ObjectState,
	registries: ICanvasRegistries,
): EdgeAnchorOutlineShape | undefined => {
	if (!isTransformedFrame(object)) {
		return undefined;
	}
	return {
		width: object.width,
		height: object.height,
		geometry: registries.objectMapper.getFeatures(object.type)?.geometry,
		outline: readCachedObjectOutline(object, registries.objectOutline),
		anchorRegion: registries.objectAnchorRegion.get(object.type)?.(object),
	};
};

/**
 * Whether the object is turned off its box (rotation, a flip): the layout places it by
 * the untransformed box, so where its outline falls along a side, or what it draws past
 * it, is no concern of it.
 */
const isTransformed = (object: TransformedFrame): boolean =>
	object.rotation % 360 !== 0 || object.scaleX < 0 || object.scaleY < 0;

/**
 * The stretch of each side the layout may end an edge on (see
 * calcEdgeAnchorOutlineRange), or undefined for an object whose outline and anchor
 * region take nothing off its box, or which is rotated or flipped: the layout places
 * it by its box.
 */
const readAnchorRanges = (
	object: ObjectState,
	shape: EdgeAnchorOutlineShape | undefined,
): LayoutGraphNode["anchorRanges"] => {
	if (
		shape === undefined ||
		(shape.outline === undefined && shape.anchorRegion === undefined) ||
		!isTransformedFrame(object) ||
		isTransformed(object)
	) {
		return undefined;
	}
	return calcEdgeAnchorOutlineRanges(shape);
};

/**
 * What the object draws past its box, which the layout keeps room for: a `"label"`
 * type's caption (calcLabelTextLayoutMargin), measured in the font its overlay draws it
 * in, as the doc layer's layout measures it from the doc.
 *
 * @param bounds - The object's box as the layout is given it
 */
const readVisualMargin = (
	object: ObjectState,
	bounds: Rect,
	registries: ICanvasRegistries,
): LayoutVisualMargin | undefined =>
	calcLabelTextLayoutMargin(
		registries.objectMapper.getFeatures(object.type)?.text,
		bounds,
		isTextStyleState(object) ? object.text?.[BODY_TEXT_SLOT_ID] : undefined,
		registries.objectTextStyleDefaults.get(object.type, BODY_TEXT_SLOT_ID),
		isTransformedFrame(object) && isTransformed(object),
	);

/**
 * The stretch of each side the object's anchor region covers (see
 * calcAnchorRegionBodyRange), or undefined for an object whose ends are stored as
 * ratios of its box: rotated or flipped ones get it all the same, as their ends are
 * converted all the same (see toStoredAnchor).
 */
const readAnchorBodyRanges = (
	shape: EdgeAnchorOutlineShape | undefined,
): LayoutGraphNode["anchorBodyRanges"] =>
	shape?.anchorRegion === undefined
		? undefined
		: calcAnchorRegionBodyRanges(shape);

/** A layout anchor (a ratio of the box's side) as the edge anchor stored (one of the anchor region's). */
const toStoredAnchor = (
	anchor: LayoutEdgeAnchor,
	shape: EdgeAnchorOutlineShape | undefined,
): LayoutEdgeAnchor =>
	shape === undefined ? anchor : toAnchorRegionSidePosition(anchor, shape);

/**
 * The connector with its route left to the engine: no corners, and no routing of its own
 * unless its corners were rounded or it is curved (see routingAfterReroute).
 */
const clearRoute = (connector: ConnectorState): ConnectorState => {
	const { routing: srcRouting, ...rest } = connector;
	const routing = routingAfterReroute(srcRouting);
	return (
		routing === undefined
			? { ...rest, points: [] }
			: { ...rest, routing, points: [] }
	) as ConnectorState;
};

/**
 * Arrange one graph and write the result into `objects`, in the same whole pixels
 * the doc layer's layout writes (packages/doc/src/ops/layout.ts), so a drawing
 * arranged here and one arranged through the doc come out the same.
 *
 * @param srcObjects - The objects as they were before the layout, which every write starts from
 * @param objects - Written in place
 * @param takenEnds - Gains the ends of every connector written as an edge
 * @returns Ids of the objects written, and the connectors whose route runs under the caption of an end's owner
 */
const layOutGraph = (
	graph: LayoutScopeGraph,
	direction: LayoutDirection,
	srcObjects: Record<string, ObjectState>,
	objects: Record<string, ObjectState>,
	takenEnds: TakenEnd[],
	registries: ICanvasRegistries,
): { writtenIds: string[]; underLabelTexts: ConnectorUnderLabelText[] } => {
	const shapeById = new Map(
		graph.nodes.map(({ id }) => [
			id,
			resolveAnchorShape(srcObjects[id], registries),
		]),
	);
	const marginById = new Map<string, LayoutVisualMargin>();
	const laidOut = computeLayeredLayout(
		graph.nodes.map(({ id, bounds, parentId }) => {
			const shape = shapeById.get(id);
			const anchorRanges = readAnchorRanges(srcObjects[id], shape);
			const anchorBodyRanges = readAnchorBodyRanges(shape);
			const visualMargin = readVisualMargin(srcObjects[id], bounds, registries);
			if (visualMargin !== undefined) {
				marginById.set(id, visualMargin);
			}
			return {
				id,
				width: bounds.width,
				height: bounds.height,
				...(parentId !== undefined ? { parentId } : {}),
				...(anchorRanges !== undefined ? { anchorRanges } : {}),
				...(anchorBodyRanges !== undefined ? { anchorBodyRanges } : {}),
				...(visualMargin !== undefined ? { visualMargin } : {}),
			};
		}),
		graph.edges,
		{ direction },
		graph.containers.map(({ id, parentId, titleHeight }) => ({
			id,
			...(parentId !== undefined ? { parentId } : {}),
			titleHeight,
		})),
	);
	const containerShapes = graph.containers.filter(({ isShape }) => isShape);
	const boxes = [...graph.nodes, ...containerShapes];
	// The same boxes as laid out: a group has none of its own, so the laid-out drawing
	// can start at its padding rather than at (0, 0).
	const containerShapeIds = new Set(containerShapes.map(({ id }) => id));
	const laidOutBoxes = [
		...laidOut.nodes,
		...laidOut.containers.filter(({ id }) => containerShapeIds.has(id)),
	];
	const origin = {
		x:
			Math.min(...boxes.map(({ bounds }) => bounds.x)) -
			Math.min(...laidOutBoxes.map(({ bounds }) => bounds.x)),
		y:
			Math.min(...boxes.map(({ bounds }) => bounds.y)) -
			Math.min(...laidOutBoxes.map(({ bounds }) => bounds.y)),
	};
	const toCanvasPoint = ({ x, y }: Point): Point => ({
		x: Math.round(origin.x + x),
		y: Math.round(origin.y + y),
	});
	const boundsById = new Map(boxes.map(({ id, bounds }) => [id, bounds]));
	const writtenIds: string[] = [];
	const routeWrittenIds = new Set<string>();
	const moveTo = (id: string, before: Rect, after: Rect): void => {
		const topLeft = toCanvasPoint(after);
		moveObjectTree(
			id,
			srcObjects,
			objects,
			{ x: topLeft.x - before.x, y: topLeft.y - before.y },
			registries.objectBehavior,
		);
	};

	for (const laidOutEdge of laidOut.edges) {
		const connector = srcObjects[laidOutEdge.id];
		if (!isConnectorState(connector)) {
			continue;
		}
		const sourceKept = isOnDeclaredConnectPoint(connector.source);
		const targetKept = isOnDeclaredConnectPoint(connector.target);
		const keepsRoute = isLayoutRouteWritten(connector);
		const label = readConnectorLabel(connector);
		const sourceId = connector.source.owner?.id as string;
		const targetId = connector.target.owner?.id as string;
		const rerouted: ConnectorState = {
			...clearRoute(connector),
			source: sourceKept
				? connector.source
				: toEdgeEndpoint(
						sourceId,
						toStoredAnchor(laidOutEdge.source, shapeById.get(sourceId)),
					),
			target: targetKept
				? connector.target
				: toEdgeEndpoint(
						targetId,
						toStoredAnchor(laidOutEdge.target, shapeById.get(targetId)),
					),
			points: keepsRoute ? laidOutEdge.points.map(toCanvasPoint) : [],
			...(keepsRoute &&
			hasConnectorLabelText(connector) &&
			laidOutEdge.labelPosition !== undefined
				? {
						text: {
							[CONNECTOR_LABEL_TEXT_SLOT_ID]: {
								...label,
								position: laidOutEdge.labelPosition,
								offset: laidOutEdge.labelOffset ?? 0,
							},
						},
					}
				: {}),
		};
		objects[connector.id] = rerouted;
		if (keepsRoute) {
			routeWrittenIds.add(connector.id);
		}
		// Kept as ratios of the box, which is what a line added later is placed on.
		takenEnds.push(
			...listEdgeAnchoredEnds([rerouted]).map((end) => {
				const shape = shapeById.get(end.ownerId);
				return shape === undefined ? end : toBoxSidePosition(end, shape);
			}),
		);
		writtenIds.push(connector.id);
	}

	for (const { id, bounds } of laidOut.nodes) {
		moveTo(id, boundsById.get(id) as Rect, bounds);
		writtenIds.push(id);
	}

	for (const { id, bounds } of laidOut.containers) {
		const before = boundsById.get(id);
		if (before === undefined) {
			// A group: it has no box of its own and follows its children.
			continue;
		}
		const container = srcObjects[id];
		if (
			registries.objectMapper.getFeatures(container.type)?.geometry ===
				"rect" &&
			isFrame(container)
		) {
			// Rounded edge by edge, as the doc layer writes x / y / width / height,
			// so an odd size does not put the centre half a pixel off.
			const width = Math.round(bounds.width);
			const height = Math.round(bounds.height);
			const topLeft = toCanvasPoint(bounds);
			const resized: ObjectState & Frame = {
				...container,
				cx: topLeft.x + width / 2,
				cy: topLeft.y + height / 2,
				width,
				height,
			};
			objects[id] = resized;
		} else {
			moveTo(id, before, bounds);
		}
		writtenIds.push(id);
	}

	// A self loop keeps its ends; its stored corners belong to where the owner was.
	for (const connectorId of graph.selfLoopIds) {
		const connector = srcObjects[connectorId];
		if (isConnectorState(connector)) {
			objects[connectorId] = clearRoute(connector);
			writtenIds.push(connectorId);
		}
	}
	return {
		writtenIds,
		underLabelTexts: listConnectorsUnderLabelText(
			laidOut.edges,
			graph.edges,
			marginById,
			(connectorId) => routeWrittenIds.has(connectorId),
		),
	};
};

/**
 * Redraw every connector with an end on an arranged container shape between the
 * facing sides of where its two ends ended up, clear of the ends already on those
 * sides, its route left to the engine. Only a connector whose both ends were
 * arranged is redrawn; an end on a declared connect point stays there.
 *
 * @param takenEnds - The ends already written, as ratios of their owner's box
 * @returns Ids of the connectors redrawn
 */
const redrawContainerConnectors = (
	state: CanvasControllerState,
	graphs: readonly LayoutScopeGraph[],
	objects: Record<string, ObjectState>,
	takenEnds: readonly TakenEnd[],
	registries: ICanvasRegistries,
): string[] => {
	const containerShapeIds = new Set(
		graphs.flatMap(({ containers }) =>
			containers.filter(({ isShape }) => isShape).map(({ id }) => id),
		),
	);
	if (containerShapeIds.size === 0) {
		return [];
	}
	const arrangedIds = new Set([
		...containerShapeIds,
		...graphs.flatMap(({ nodes }) => nodes.map(({ id }) => id)),
	]);
	const boxOf = (id: string): Rect | undefined =>
		arrangedIds.has(id) ? measureObjectBounds(objects[id], objects) : undefined;
	const freeEnds = createTakenEnds(takenEnds);
	// Read on the objects as the layout left them: a container shape was resized.
	const placeEnd = (
		ownerId: string,
		side: LayoutEdgeAnchor["side"],
		box: Rect,
	): LayoutEdgeAnchor => {
		const object = objects[ownerId];
		const shape = resolveAnchorShape(object, registries);
		return toStoredAnchor(
			freeEnds.place(
				ownerId,
				side,
				box,
				readAnchorRanges(object, shape)?.[side],
				readAnchorBodyRanges(shape)?.[side],
			),
			shape,
		);
	};
	const redrawnIds: string[] = [];
	for (const srcConnector of collectConnectorsInTreeOrder(state)) {
		const connector = objects[srcConnector.id];
		if (!isConnectorState(connector)) {
			continue;
		}
		const sourceId = connector.source.owner?.id;
		const targetId = connector.target.owner?.id;
		if (
			sourceId === undefined ||
			targetId === undefined ||
			!(containerShapeIds.has(sourceId) || containerShapeIds.has(targetId))
		) {
			continue;
		}
		const sourceBox = boxOf(sourceId);
		const targetBox = boxOf(targetId);
		if (sourceBox === undefined || targetBox === undefined) {
			continue;
		}
		const sides = calcFacingSides(sourceBox, targetBox);
		const redrawn: ConnectorState = {
			...clearRoute(connector),
			source: isOnDeclaredConnectPoint(connector.source)
				? connector.source
				: toEdgeEndpoint(
						sourceId,
						placeEnd(sourceId, sides.source.side, sourceBox),
					),
			target: isOnDeclaredConnectPoint(connector.target)
				? connector.target
				: toEdgeEndpoint(
						targetId,
						placeEnd(targetId, sides.target.side, targetBox),
					),
		};
		objects[connector.id] = redrawn;
		redrawnIds.push(connector.id);
	}
	return redrawnIds;
};

/**
 * Arrange each graph on its own and write the result: nodes moved to their new
 * places, container shapes moved (and resized when their geometry is a rect's) around
 * their members, every connector between arranged objects re-anchored on the facing
 * sides with a right-angled route (a curved one with no vertices, drawn as a curve
 * between its new ends), and self loops left to the engine. Each graph
 * keeps the top-left its nodes and container shapes occupied together. A connector
 * routed through the caption of an end's owner is moved to just beneath that owner in
 * the stacking order (restackUnderLabelTexts). Group frames are not touched;
 * the settling after the command fits them (groupFrameSettleStep).
 *
 * @param graphs - From resolveLayoutScope; their nodes must not overlap
 * @returns The new object map and root ids (`state.rootIds` itself when nothing at the root was restacked), the ids of every object written, and the ids of the parents whose children were restacked
 */
export const applyLayoutResult = (
	state: CanvasControllerState,
	graphs: readonly LayoutScopeGraph[],
	direction: LayoutDirection,
	registries: ICanvasRegistries,
): {
	objects: Record<string, ObjectState>;
	rootIds: string[];
	writtenIds: string[];
	restackedParentIds: string[];
} => {
	const objects = { ...state.objects };
	const takenEnds: TakenEnd[] = [];
	const laidOutGraphs = graphs.map((graph) =>
		layOutGraph(
			graph,
			direction,
			state.objects,
			objects,
			takenEnds,
			registries,
		),
	);
	const writtenIds = laidOutGraphs.flatMap((laidOut) => laidOut.writtenIds);
	writtenIds.push(
		...redrawContainerConnectors(state, graphs, objects, takenEnds, registries),
	);
	const { rootIds, restackedParentIds } = restackUnderLabelTexts(
		state.rootIds,
		objects,
		laidOutGraphs.flatMap(({ underLabelTexts }) => underLabelTexts),
	);
	return { objects, rootIds, writtenIds, restackedParentIds };
};
