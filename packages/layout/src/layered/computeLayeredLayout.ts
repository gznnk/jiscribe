import type { Point, Rect } from "@jiscribe/geometry";

import { alignTiedColumns } from "./alignTiedColumns/alignTiedColumns";
import { alignTiedTops } from "./alignTiedTops";
import { calcLabelBox } from "./calcLabelBox";
import { type OwnMarginLengths, calcLabelPosition } from "./calcLabelPosition";
import { calcOrthogonalPath } from "./calcOrthogonalPath";
import { calcRankFacingSides } from "./calcRankFacingSides";
import { type EdgeToAnchor, chooseEdgeAnchors } from "./chooseEdgeAnchors";
import { canLoosePartsStretchRanks } from "./looseParts/canLoosePartsStretchRanks";
import { listDrawnBoxes, listPlacedBoxes } from "./looseParts/listDrawnBoxes";
import {
	type PlacedGraph,
	calcPlacedBounds,
	setLoosePartsBeside,
} from "./looseParts/setLoosePartsBeside";
import { type LooseSplit, splitLooseParts } from "./looseParts/splitLooseParts";
import { straightenMainLines } from "./mainLines/straightenMainLines";
import { pinToOrigin } from "./pinToOrigin";
import { reserveTitleBands } from "./reserveTitleBands";
import { routeTiedEdges } from "./routeTiedEdges";
import { createRowIndex, dropBorderPoints } from "./RowIndex";
import { type DagreResult, runDagre } from "./runDagre";
import {
	type SideRooms,
	addSideRooms,
	calcArrowheadRooms,
	calcLackingRooms,
	growVisualMargins,
} from "./sideRooms";
import {
	type GapLaneEnd,
	type GapLaneMarginBox,
	spreadGapLanes,
} from "./spreadGapLanes";
import {
	LAYERED_LAYOUT_DEFAULTS,
	type LaidOutContainer,
	type LaidOutEdge,
	type LaidOutNode,
	type LayeredGraph,
	type LayeredLayoutOptions,
	type LayeredLayoutResult,
	type LayoutGraphContainer,
	type LayoutGraphEdge,
	type LayoutGraphNode,
} from "./types";
import { hasVisualMargin, readVisualMargin } from "./visualMargin";
import { calcAnchorPoint } from "../shared/calcAnchorPoint";
import { isSameCoordinate } from "../shared/coordinate";
import {
	type SeatedEnd,
	listTiedSpots,
	requireEdgeEnds,
} from "../shared/edgeEnds";
import type { LabelPlacement } from "../shared/labelClearances";
import { type LayoutAxis, createLayoutAxis } from "../shared/LayoutAxis";
import { isVerticalFlow } from "../shared/LayoutDirection";
import { toSegmentRect } from "../shared/toSegmentRect";
import type { LayoutArrowhead, LayoutSide } from "../shared/types";

/** Length of a right-angled route in px. */
const calcPathLength = (path: readonly Point[]): number =>
	path
		.slice(1)
		.reduce(
			(sum, end, index) =>
				sum + Math.abs(end.x - path[index].x) + Math.abs(end.y - path[index].y),
			0,
		);

/**
 * A position along a route measured on the route with its own-margin stretches cut
 * off (see OwnMarginLengths), as a position along the whole route; as given when
 * nothing is cut off or nothing would be left.
 */
const toPositionAlongWholePath = (
	position: number,
	path: readonly Point[],
	ownMarginLengths: OwnMarginLengths,
): number => {
	const { start, end } = ownMarginLengths;
	if (start === 0 && end === 0) {
		return position;
	}
	const pathLength = calcPathLength(path);
	if (start + end >= pathLength) {
		return position;
	}
	return (start + position * (pathLength - start - end)) / pathLength;
};

/**
 * How many times at most everything is laid out again with more room between the boxes
 * (see calcLackingRooms): the boxes, and with them the routes, come to stand elsewhere
 * each time, so one more round may still find a gap too narrow.
 */
const WIDENING_PASSES = 2;

/**
 * The most work the routing of a pass may have taken for everything to be laid out once
 * more (see EdgeRouter.workCount): some eighty boxes with four edges to every three take
 * that much, and each pass of theirs about half a second.
 */
const WIDENING_WORK_LIMIT = 1_000_000;

/** What one pass of the layout comes to, with what decides on another. */
type LayoutPass = {
	result: LayeredLayoutResult;
	ranks: DagreResult["ranks"];
	/**
	 * The work that routing edges around the boxes instead of between the ranks took (see
	 * EdgeRouter.workCount); undefined when no edge was.
	 */
	routingWorkCount: number | undefined;
};

const isSelfLoop = ({ sourceId, targetId }: LayoutGraphEdge): boolean =>
	sourceId === targetId;

/** Whether each end's tie, if it has one, gives the side facing the other box along the rank axis. */
const canRunBetweenRanks = (
	{ edge: { sourceTie, targetTie }, sourceBounds, targetBounds }: EdgeToAnchor,
	axis: LayoutAxis,
): boolean => {
	const { sourceSide, targetSide } = calcRankFacingSides(
		sourceBounds,
		targetBounds,
		axis,
	);
	return (
		(sourceTie === undefined || sourceTie[sourceSide] !== undefined) &&
		(targetTie === undefined || targetTie[targetSide] !== undefined)
	);
};

/**
 * The ends that sit at a known spot though their edge gets no route between the ranks: a
 * self loop's on every side its ties give, as which side it runs from is not told, and
 * another edge's where its tie gives one side alone.
 */
const listKnownEnds = (
	edge: LayoutGraphEdge,
): (SeatedEnd & { ownerId: string })[] =>
	[
		{
			ownerId: edge.sourceId,
			spots: listTiedSpots(edge.sourceTie, edge.sourceArrowhead),
		},
		{
			ownerId: edge.targetId,
			spots: listTiedSpots(edge.targetTie, edge.targetArrowhead),
		},
	].flatMap(({ ownerId, spots }) =>
		isSelfLoop(edge) || spots.length === 1
			? spots.map((spot) => ({ ...spot, ownerId }))
			: [],
	);

/** The ends that reach into the gaps between the ranks and that spreadGapLanes has to heed. */
const listGapLaneEnds = (
	ends: readonly (Omit<GapLaneEnd, "isAhead"> & { side: LayoutSide })[],
	{ aheadSide, behindSide }: LayoutAxis,
): GapLaneEnd[] =>
	ends.flatMap(({ side, ...end }) =>
		(end.isTied || end.arrowhead !== undefined) &&
		(side === aheadSide || side === behindSide)
			? [{ ...end, isAhead: side === aheadSide }]
			: [],
	);

/**
 * A route between the ranks as the routing around the boxes takes one, right-angled. One
 * crossing between two ranks that touch at a container's border has no point left there to
 * bend at (see dropBorderPoints) and runs askew; it is taken to bend halfway.
 */
const toRightAngledPath = (path: readonly Point[], axis: LayoutAxis): Point[] =>
	path.flatMap((point, index) => {
		const previous = path[index - 1];
		if (
			previous === undefined ||
			isSameCoordinate(previous.x, point.x) ||
			isSameCoordinate(previous.y, point.y)
		) {
			return [point];
		}
		const halfway = (axis.along(previous) + axis.along(point)) / 2;
		return [
			axis.make(axis.across(previous), halfway),
			axis.make(axis.across(point), halfway),
			point,
		];
	});

/**
 * The stages of computeLayeredLayout that place the boxes, run once.
 *
 * @param rooms - Room to keep beside boxes in their ranks, on top of their visual
 *   margins: it counts for where the boxes are placed and for nothing after that
 */
const placeBoxes = (
	{ nodes, containers, edges }: LayeredGraph,
	options: Required<LayeredLayoutOptions>,
	rooms: SideRooms,
	axis: LayoutAxis,
): DagreResult => {
	const nodesToPlace = growVisualMargins(nodes, rooms, axis);
	return pinToOrigin(
		alignTiedColumns(
			straightenMainLines(
				runDagre(nodesToPlace, edges, options, containers),
				nodesToPlace,
				options.nodeSpacing,
				axis,
			),
			nodesToPlace,
			edges,
			options.nodeSpacing,
			axis,
		),
	);
};

/**
 * The stages of computeLayeredLayout after the boxes are placed, run once.
 *
 * @param placed - What placeBoxes gave for the graph; not to be used again, since the
 *   boxes in it are moved to make the edges room
 */
const routeEdges = (
	placed: DagreResult,
	{ nodes, containers, edges }: LayeredGraph,
	options: Required<LayeredLayoutOptions>,
	axis: LayoutAxis,
): LayoutPass => {
	const rows = createRowIndex(placed.nodes, placed.containers, axis);
	const boundsById = new Map(
		placed.nodes.map(({ id, bounds }) => [id, bounds] as const),
	);
	const nodeById = new Map(nodes.map((node) => [node.id, node] as const));
	const everyRoute = placed.edges.map((dagreEdge) => ({
		edge: dagreEdge.edge,
		sourceBounds: boundsById.get(dagreEdge.edge.sourceId)!,
		targetBounds: boundsById.get(dagreEdge.edge.targetId)!,
		sourceAnchorRanges: nodeById.get(dagreEdge.edge.sourceId)?.anchorRanges,
		targetAnchorRanges: nodeById.get(dagreEdge.edge.targetId)?.anchorRanges,
		sourceAnchorBodyRanges: nodeById.get(dagreEdge.edge.sourceId)
			?.anchorBodyRanges,
		targetAnchorBodyRanges: nodeById.get(dagreEdge.edge.targetId)
			?.anchorBodyRanges,
		points: dropBorderPoints(dagreEdge.points, rows, axis),
		labelPoint:
			dagreEdge.labelIndex === undefined
				? undefined
				: { ...dagreEdge.points[dagreEdge.labelIndex] },
		isOnMainLine: dagreEdge.isOnMainLine,
	}));
	const routes = everyRoute.filter((route) => canRunBetweenRanks(route, axis));
	const idsBetweenRanks = new Set(routes.map(({ edge }) => edge.id));
	const otherEdges = edges.filter(({ id }) => !idsBetweenRanks.has(id));

	const knownEnds = otherEdges.flatMap(listKnownEnds);
	const anchors = chooseEdgeAnchors(routes, rows, axis, knownEnds);
	const paths = routes.map((route, index) =>
		calcOrthogonalPath(
			calcAnchorPoint(route.sourceBounds, anchors[index].source),
			calcAnchorPoint(route.targetBounds, anchors[index].target),
			route.points,
			rows,
			axis,
		),
	);

	const everyBox = [...placed.nodes, ...placed.containers].map(
		({ bounds }) => bounds,
	);
	const marginBoxes = placed.nodes.flatMap(
		({ id, bounds }): GapLaneMarginBox[] => {
			const margin = nodeById.get(id)?.visualMargin;
			return hasVisualMargin(margin) ? [{ box: bounds, margin }] : [];
		},
	);
	const gapLaneEnds = listGapLaneEnds(
		[
			...routes.flatMap(({ edge }, index) => {
				const path = paths[index];
				const { source, target } = anchors[index];
				return [
					{
						side: source.side,
						tip: path[0],
						isTied: edge.sourceTie !== undefined,
						arrowhead: edge.sourceArrowhead,
					},
					{
						side: target.side,
						tip: path[path.length - 1],
						isTied: edge.targetTie !== undefined,
						arrowhead: edge.targetArrowhead,
					},
				];
			}),
			...knownEnds.map(({ ownerId, side, t, arrowhead }) => ({
				side,
				tip: calcAnchorPoint(boundsById.get(ownerId) as Rect, { side, t }),
				isTied: true,
				arrowhead,
			})),
		],
		axis,
	);
	spreadGapLanes(
		paths,
		options.direction,
		options.rankSpacing,
		routes.map(({ edge, labelPoint }) =>
			labelPoint !== undefined && edge.label !== undefined
				? { point: labelPoint, alongExtent: axis.alongSize(edge.label) }
				: undefined,
		),
		everyBox,
		marginBoxes,
		gapLaneEnds,
	);

	const movablePoints = new Set<Point>();
	for (const path of paths) {
		for (const point of path) {
			movablePoints.add(point);
		}
	}
	for (const { labelPoint } of routes) {
		if (labelPoint !== undefined) {
			movablePoints.add(labelPoint);
		}
	}
	reserveTitleBands(placed.containers, movablePoints, everyBox);

	// A bundle decided where its labels go, on the route as if its own-margin
	// stretches were not there; any other label is placed from its route.
	const placeLabel = (
		path: readonly Point[],
		labelPoint: Point | undefined,
		label: LayoutGraphEdge["label"],
		bundlePosition: number | undefined,
		obstacles: readonly Rect[],
		ownMarginLengths: OwnMarginLengths,
	): LabelPlacement | undefined => {
		if (labelPoint === undefined || label === undefined) {
			return undefined;
		}
		if (bundlePosition !== undefined) {
			return {
				position: toPositionAlongWholePath(
					bundlePosition,
					path,
					ownMarginLengths,
				),
				offset: 0,
			};
		}
		return calcLabelPosition(
			path,
			labelPoint,
			label,
			options.direction,
			options.rankSpacing,
			obstacles,
			ownMarginLengths,
		);
	};
	const calcOwnMarginLength = (
		nodeId: string,
		side: LayoutSide,
		arrowhead: LayoutArrowhead | undefined,
	): number =>
		Math.max(
			readVisualMargin(nodeById.get(nodeId)?.visualMargin, side),
			arrowhead?.length ?? 0,
		);
	const edgesBetweenRanks: LaidOutEdge[] = routes.map((route, index) => {
		const path = paths[index];
		const anchor = anchors[index];
		const placement = placeLabel(
			path,
			route.labelPoint,
			route.edge.label,
			anchor.labelPosition,
			[route.sourceBounds, route.targetBounds],
			{
				start: calcOwnMarginLength(
					route.edge.sourceId,
					anchor.source.side,
					route.edge.sourceArrowhead,
				),
				end: calcOwnMarginLength(
					route.edge.targetId,
					anchor.target.side,
					route.edge.targetArrowhead,
				),
			},
		);
		return {
			id: route.edge.id,
			source: anchor.source,
			target: anchor.target,
			points: path.slice(1, -1),
			...(placement !== undefined
				? { labelPosition: placement.position, labelOffset: placement.offset }
				: {}),
		};
	});

	const drawnPaths = paths.map((path) => toRightAngledPath(path, axis));
	const labelBoxes = edgesBetweenRanks.flatMap(
		({ labelPosition, labelOffset = 0 }, index) => {
			const { label } = routes[index].edge;
			return label === undefined || labelPosition === undefined
				? []
				: [
						calcLabelBox(
							paths[index],
							{ position: labelPosition, offset: labelOffset },
							label,
						),
					];
		},
	);
	if (isVerticalFlow(options.direction)) {
		alignTiedTops(
			placed,
			nodeById,
			routes.map(({ edge }) => edge),
			otherEdges,
			[
				...drawnPaths.flatMap((path) =>
					path
						.slice(1)
						.map((point, index) => toSegmentRect(path[index], point)),
				),
				...labelBoxes,
			],
		);
	}

	const placedResult = {
		nodes: placed.nodes,
		containers: placed.containers.map(({ id, bounds }) => ({ id, bounds })),
	};
	if (otherEdges.every(isSelfLoop)) {
		return {
			result: {
				...placedResult,
				edges: edgesBetweenRanks,
				unroutedEdgeIds: otherEdges.map(({ id }) => id),
			},
			ranks: placed.ranks,
			routingWorkCount: undefined,
		};
	}

	const {
		edges: edgesAroundBoxes,
		unroutedEdgeIds,
		workCount,
	} = routeTiedEdges(otherEdges, placedResult, nodeById, containers, {
		paths: routes.map(({ edge }, index) => ({
			points: drawnPaths[index],
			sourceArrowhead: edge.sourceArrowhead,
			targetArrowhead: edge.targetArrowhead,
		})),
		labelBoxes,
	});
	const laidOutById = new Map(
		[...edgesBetweenRanks, ...edgesAroundBoxes].map(
			(laidOut) => [laidOut.id, laidOut] as const,
		),
	);
	return {
		result: {
			...placedResult,
			edges: edges.flatMap(({ id }) => laidOutById.get(id) ?? []),
			unroutedEdgeIds,
		},
		ranks: placed.ranks,
		routingWorkCount: workCount,
	};
};

/** Place a graph's boxes with no more room beside them than the arrowheads there need. */
const placeBoxesUnwidened = (
	graph: LayeredGraph,
	options: Required<LayeredLayoutOptions>,
	axis: LayoutAxis,
): DagreResult =>
	placeBoxes(
		graph,
		options,
		calcArrowheadRooms(graph.edges, options.nodeSpacing, axis),
		axis,
	);

/**
 * Finish a layout from where its boxes were placed, laying it out again as long as boxes
 * of a rank stand too near each other for the routes between them (see computeLayeredLayout).
 *
 * @param firstPlaced - What placeBoxesUnwidened gave for the graph; not to be used again (see routeEdges)
 */
const finishLayout = (
	firstPlaced: DagreResult,
	graph: LayeredGraph,
	options: Required<LayeredLayoutOptions>,
	axis: LayoutAxis,
): LayeredLayoutResult => {
	let rooms = calcArrowheadRooms(graph.edges, options.nodeSpacing, axis);
	let pass = routeEdges(firstPlaced, graph, options, axis);
	for (
		let count = 0;
		count < WIDENING_PASSES &&
		pass.routingWorkCount !== undefined &&
		pass.routingWorkCount <= WIDENING_WORK_LIMIT;
		count += 1
	) {
		const lackingRooms = calcLackingRooms(
			pass.result,
			pass.ranks,
			graph.nodes,
			graph.edges,
			axis,
		);
		if (lackingRooms.size === 0) {
			break;
		}
		rooms = addSideRooms(rooms, lackingRooms);
		pass = routeEdges(
			placeBoxes(graph, options, rooms, axis),
			graph,
			options,
			axis,
		);
	}
	return pass.result;
};

/**
 * Lay the flow out without the loose parts and set those beside it, where that makes the
 * drawing cover less. That is judged before the edges are routed, so where their routes
 * then widen the gaps it may still come out larger.
 *
 * @param togetherBounds - The box around the graph with all of it in the ranks, as placeBoxesUnwidened has it
 * @returns The layout, in the order of `graph`; undefined where it would not cover less
 */
const layOutLooseApart = (
	graph: LayeredGraph,
	{ flow, before, after }: LooseSplit,
	togetherBounds: Rect,
	options: Required<LayeredLayoutOptions>,
	axis: LayoutAxis,
): LayeredLayoutResult | undefined => {
	const layOutLoose = (part: LayeredGraph): PlacedGraph => {
		const [{ id, width, height }] = part.nodes;
		// There may be hundreds of single boxes, and dagre has nothing to place in one.
		const laidOut =
			part.nodes.length === 1 && part.containers.length === 0
				? {
						nodes: [{ id, bounds: { x: 0, y: 0, width, height } }],
						containers: [],
						edges: [],
					}
				: finishLayout(
						placeBoxesUnwidened(part, options, axis),
						part,
						options,
						axis,
					);
		return {
			...laidOut,
			drawnBoxes: listDrawnBoxes(part, laidOut, options.nodeSpacing, axis),
		};
	};
	const looseBefore = before.map(layOutLoose);
	const looseAfter = after.map(layOutLoose);

	const flowPlaced = placeBoxesUnwidened(flow, options, axis);
	const apartBounds = calcPlacedBounds(
		setLoosePartsBeside(
			{
				...flowPlaced,
				drawnBoxes: listPlacedBoxes(
					flow,
					flowPlaced,
					options.nodeSpacing,
					axis,
				),
			},
			looseBefore,
			looseAfter,
			options,
			axis,
		),
	);
	if (
		apartBounds.width * apartBounds.height >=
		togetherBounds.width * togetherBounds.height
	) {
		return undefined;
	}

	const laidOutFlow = finishLayout(flowPlaced, flow, options, axis);
	const { flowMove, ...boxes } = setLoosePartsBeside(
		{
			...laidOutFlow,
			drawnBoxes: listDrawnBoxes(flow, laidOutFlow, options.nodeSpacing, axis),
		},
		looseBefore,
		looseAfter,
		options,
		axis,
	);
	const nodeById = new Map(boxes.nodes.map((node) => [node.id, node] as const));
	const containerById = new Map(
		boxes.containers.map((container) => [container.id, container] as const),
	);
	const routedIds = new Set(laidOutFlow.edges.map(({ id }) => id));
	return {
		nodes: graph.nodes.map(({ id }) => nodeById.get(id) as LaidOutNode),
		containers: graph.containers.map(
			({ id }) => containerById.get(id) as LaidOutContainer,
		),
		edges: laidOutFlow.edges.map((edge) => ({
			...edge,
			points: edge.points.map(({ x, y }) => ({
				x: x + flowMove.x,
				y: y + flowMove.y,
			})),
		})),
		unroutedEdgeIds: graph.edges.flatMap(({ id }) =>
			routedIds.has(id) ? [] : [id],
		),
	};
};

/**
 * Arrange a directed graph in layers (the Sugiyama scheme dagre implements): nodes are
 * ranked so edges point one way, ordered within each rank to reduce crossings, then
 * placed. The result is translated so the top-left of the boxes and containers is
 * (0, 0); the caller decides where it goes.
 *
 * The stages, in order: dagre places the boxes and routes each edge as a polyline
 * (runDagre); the boxes and points of the flow's main line are put on one line and
 * unconnected flows closed up to each other (straightenMainLines), boxes with tied edges
 * that nearly stand on one line across the ranks are put on it (alignTiedColumns), and the
 * whole is moved to the origin (pinToOrigin); each edge's ends are chosen on the facing sides
 * (chooseEdgeAnchors); the polyline becomes a right-angled route (calcOrthogonalPath);
 * routes crossing one gap take lanes, and a gap too narrow for them is widened
 * (spreadGapLanes); every container's title band is kept clear (reserveTitleBands);
 * each label is placed on its route (calcLabelPosition).
 *
 * The loose parts of the graph (see splitLooseParts: a title, a legend, a list no edge
 * joins to anything) go in the first ranks with the flow. Where that spreads the ranks for
 * the sake of a loose part (canLoosePartsStretchRanks), the flow is laid out without them
 * and they stand in a row on either side of it, level with its first rank, if the whole
 * covers less for it (layOutLooseApart).
 *
 * An edge tied to places of its boxes (see {@link LayoutEndTie}) goes through the same
 * stages when it can be met there on the sides facing each other along the rank axis.
 * One that cannot is left out from the choice of the ends on, and routed around the
 * boxes, the other routes and their labels once those are finished (routeTiedEdges). Just
 * before that, where the ranks run up or down, the boxes of a rank with such an edge are
 * lined up on their top edges instead of their centres (alignTiedTops). As long as boxes of
 * a rank then stand too near each other for the routes between them, everything is laid
 * out again with that much room added there (calcLackingRooms), WIDENING_PASSES times at
 * the most, and not once a pass took more work than WIDENING_WORK_LIMIT. A self loop is
 * given no route, but the arrowheads of its tied ends are kept clear all the same, on every
 * side its ties give.
 *
 * An arrowhead given for an end is kept off throughout: lanes and routes turn past it, and
 * a gap too narrow for that is widened.
 *
 * @param nodes - The boxes to place, each with the size it keeps; ids must be distinct.
 *   A node's `anchorRanges` keeps every edge end on it inside the stretch it gives,
 *   and its `anchorBodyRanges` is what the ends are centred and fanned out on. Its
 *   `visualMargin` is room kept around the box as part of the node, which an edge
 *   ending on the side it grows crosses straight and carries no label in (see
 *   {@link LayoutGraphNode.visualMargin})
 * @param edges - Directed edges between those ids. Several edges between the same pair are
 *   kept apart; an edge naming an id not in `nodes` is an error. An edge with a `label`
 *   gets room for it, in the gap it crosses or beside a rank it passes. A malformed
 *   `sourceTie` or `targetTie` (see {@link LayoutEndTie}), or an arrowhead with a size that
 *   is not a finite number of 0 or more, is an error as well
 * @param options - Direction and gaps; see {@link LAYERED_LAYOUT_DEFAULTS}
 * @param containers - Containers nodes may sit inside (see {@link LayoutGraphContainer}); ids must be
 *   distinct from the nodes' and each other's, a parent must be another container, every
 *   container must hold a node or a container, and an edge ending on a container is an error. A
 *   container's `titleHeight` is kept clear below its top edge
 * @returns Every node's new top-left, every container's box, and, for every edge that is not
 *   a self loop, where it meets each box (on the facing sides, fanned out toward where it
 *   goes, or where it is tied) and the corners of a route between them. A self loop, and an
 *   edge with a tie that is left without a route, is named in
 *   {@link LayeredLayoutResult.unroutedEdgeIds} instead
 */
export const computeLayeredLayout = (
	nodes: readonly LayoutGraphNode[],
	edges: readonly LayoutGraphEdge[],
	options: LayeredLayoutOptions = {},
	containers: readonly LayoutGraphContainer[] = [],
): LayeredLayoutResult => {
	const resolvedOptions = { ...LAYERED_LAYOUT_DEFAULTS, ...options };
	const axis = createLayoutAxis(resolvedOptions.direction);
	edges.forEach((edge) => {
		requireEdgeEnds(edge, `edge ${edge.id}`);
	});
	const graph: LayeredGraph = { nodes, containers, edges };
	const placed = placeBoxesUnwidened(graph, resolvedOptions, axis);
	const split = splitLooseParts(graph);
	const laidOutApart =
		split !== undefined &&
		canLoosePartsStretchRanks(
			placed.ranks,
			split,
			resolvedOptions.rankSpacing,
			axis,
		)
			? layOutLooseApart(
					graph,
					split,
					calcPlacedBounds(placed),
					resolvedOptions,
					axis,
				)
			: undefined;
	return laidOutApart ?? finishLayout(placed, graph, resolvedOptions, axis);
};
