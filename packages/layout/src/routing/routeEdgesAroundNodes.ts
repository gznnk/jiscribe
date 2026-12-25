import {
	type BoundingBox,
	convertRectToBoundingBox,
	doRectsOverlap,
	type Point,
	type Rect,
} from "@jiscribe/geometry";

import { EDGE_ROUTE_MARGIN } from "./edgeRoutingCosts";
import {
	isOwnWall,
	listContendedSideKeys,
	listEndCandidates,
} from "./endCandidates";
import { isRectInside } from "../shared/isRectInside";
import { placeRouteLabels } from "./labels/placeRouteLabels";
import { nudgeRoutes } from "./nudge/nudgeRoutes";
import type { RouteEnd, RouteToNudge } from "./nudge/routeSegments";
import {
	EdgeRouter,
	type Obstacle,
	type PreparedEdge,
} from "./search/EdgeRouter";
import {
	OUTWARD_DIRECTIONS,
	STEP_X,
	STEP_Y,
	createRouteLines,
	toGridLines,
} from "./search/RouteGrid";
import { collectOrigins } from "./search/routeOrigins";
import type {
	DrawnPath,
	EdgeRoutingOptions,
	EdgeRoutingResult,
	RoutableEdge,
	RoutableNode,
	RoutedEdge,
} from "./types";
import {
	readAnchorRange,
	scaleIntoBodyWithinUsable,
} from "../shared/anchorRange";
import { calcAnchorPoint } from "../shared/calcAnchorPoint";
import {
	ceilCoordinate,
	floorCoordinate,
	isSameCoordinate,
} from "../shared/coordinate";
import { listTiedSpots, requireEdgeEnds } from "../shared/edgeEnds";
import { EDGE_ANCHOR_FAN_RANGE } from "../shared/edgeSpacing";
import { createSideAxis } from "../shared/LayoutAxis";
import { toSideKey } from "../shared/layoutSides";
import { calcSideRatio, columnAt } from "../shared/straightAnchor";
import type { LayoutArrowhead, LayoutEdgeAnchor } from "../shared/types";

/**
 * What the nudging needs of an end at `point` on `node` (see RouteEnd): its slide is
 * the side's fan stretch (EDGE_ANCHOR_FAN_RANGE of the side's body within its usable
 * stretch, as a layered layout fans several ends over it) widened to hold `point`,
 * rounded inward to whole px and widened again to `point` itself where that cut it off;
 * a tied end has `point` alone.
 *
 * @param walls - The edge's walls, in the order the route lists them
 * @param isTied - Whether the end is tied to where it sits
 */
const toRouteEnd = (
	node: RoutableNode,
	{ side }: LayoutEdgeAnchor,
	point: Point,
	walls: readonly Obstacle[],
	isTied: boolean,
	arrowhead: LayoutArrowhead | undefined,
): RouteEnd => {
	const axis = createSideAxis(side);
	const across = axis.across(point);
	const fan = scaleIntoBodyWithinUsable(
		readAnchorRange(node.anchorBodyRanges, side),
		readAnchorRange(node.anchorRanges, side),
		EDGE_ANCHOR_FAN_RANGE,
	);
	const ownWallIndices: number[] = [];
	walls.forEach((wall, index) => {
		if (isOwnWall(wall, node, side)) {
			ownWallIndices.push(index);
		}
	});
	return {
		sideKey: toSideKey(node.id, side),
		slide: isTied
			? { min: across, max: across }
			: {
					min: Math.min(
						ceilCoordinate(
							Math.min(columnAt(node.bounds, fan.min, axis), across),
						),
						across,
					),
					max: Math.max(
						floorCoordinate(
							Math.max(columnAt(node.bounds, fan.max, axis), across),
						),
						across,
					),
				},
		ownWallIndices,
		...(isTied ? { isFixed: true as const } : {}),
		...(arrowhead !== undefined ? { arrowhead } : {}),
	};
};

/**
 * The arrowheads of a self loop's tied ends, each as a drawn path no longer than itself:
 * which side the loop runs from is not told, so there is one on every side a tie gives.
 */
const listSelfLoopPaths = (
	{ sourceTie, targetTie, sourceArrowhead, targetArrowhead }: RoutableEdge,
	bounds: Rect,
): DrawnPath[] =>
	[
		...listTiedSpots(sourceTie, sourceArrowhead),
		...listTiedSpots(targetTie, targetArrowhead),
	].flatMap(({ side, t, arrowhead }) => {
		if (arrowhead === undefined || arrowhead.length === 0) {
			return [];
		}
		const tip = calcAnchorPoint(bounds, { side, t });
		const outward = OUTWARD_DIRECTIONS[side];
		return [
			{
				points: [
					tip,
					{
						x: tip.x + STEP_X[outward] * arrowhead.length,
						y: tip.y + STEP_Y[outward] * arrowhead.length,
					},
				],
				sourceArrowhead: arrowhead,
			},
		];
	});

/**
 * Refuse a drawn path nothing can be kept off: one of fewer than two points, or with one
 * that is not finite or not straight across or straight up or down from the one before it.
 */
const requireDrawnPath = (path: DrawnPath, index: number): void => {
	const subject = `drawn path ${index}`;
	const { points } = path;
	if (points.length < 2) {
		throw new Error(`${subject} has fewer than two points`);
	}
	points.forEach(({ x, y }, at) => {
		if (!Number.isFinite(x) || !Number.isFinite(y)) {
			throw new Error(`${subject} has a point that is not finite: ${x},${y}`);
		}
		const previous = points[at - 1];
		if (
			previous !== undefined &&
			!isSameCoordinate(previous.x, x) &&
			!isSameCoordinate(previous.y, y)
		) {
			throw new Error(
				`${subject} runs askew from ${previous.x},${previous.y} to ${x},${y}`,
			);
		}
	});
	requireEdgeEnds(path, subject);
};

/** A drawn path as the nudging takes it, its ends on no side that another end could share. */
const toDrawnRoute = (
	{ points, sourceArrowhead, targetArrowhead }: DrawnPath,
	index: number,
): RouteToNudge => {
	const toDrawnEnd = (
		endName: "source" | "target",
		tip: Point,
		next: Point,
		arrowhead: LayoutArrowhead | undefined,
	): RouteEnd => {
		const across = isSameCoordinate(tip.x, next.x) ? tip.x : tip.y;
		return {
			sideKey: `drawnPath\u0000${index}\u0000${endName}`,
			slide: { min: across, max: across },
			ownWallIndices: [],
			isFixed: true,
			...(arrowhead !== undefined ? { arrowhead } : {}),
		};
	};
	const last = points.length - 1;
	return {
		path: points.map((point) => ({ ...point })),
		walls: [],
		source: toDrawnEnd("source", points[0], points[1], sourceArrowhead),
		target: toDrawnEnd(
			"target",
			points[last],
			points[last - 1],
			targetArrowhead,
		),
		isDrawn: true,
	};
};

/** How many times at most every route is taken back and found again against the others. */
const REROUTE_PASSES = 2;

/**
 * How much work the routing again may take, as a share of what routing every edge once
 * took (EdgeRouter.workCount), so a large drawing takes at most that much longer; past it
 * the routes stay as they are.
 */
const REROUTE_WORK_SHARE = 0.5;

/**
 * The work the routing again may take whatever the share allows (EdgeRouter.workCount):
 * several times what a drawing of some fifty edges takes to route once, so a drawing of
 * that size is routed again until it settles or the passes run out.
 */
const REROUTE_WORK_FLOOR = 100_000;

const isSameRoute = (a: RoutedEdge, b: RoutedEdge): boolean =>
	a.source.side === b.source.side &&
	a.source.t === b.source.t &&
	a.target.side === b.target.side &&
	a.target.t === b.target.t &&
	a.points.length === b.points.length &&
	a.points.every(
		(point, index) =>
			point.x === b.points[index].x && point.y === b.points[index].y,
	);

/**
 * The innermost of `borders` that both nodes' boxes lie inside, edges included (see
 * isRectInside): what a prepared edge takes as its `sharedBorder`. Undefined when no
 * border holds both.
 */
const findInnermostSharedBorder = (
	borders: readonly Rect[],
	source: RoutableNode,
	target: RoutableNode,
): BoundingBox | undefined => {
	let innermost: Rect | undefined;
	for (const border of borders) {
		if (
			isRectInside(border, source.bounds) &&
			isRectInside(border, target.bounds) &&
			(innermost === undefined ||
				border.width * border.height < innermost.width * innermost.height)
		) {
			innermost = border;
		}
	}
	return innermost === undefined
		? undefined
		: convertRectToBoundingBox(innermost);
};

/**
 * `anchor` moved to where the nudging left its end, `point`; `anchor` itself when the
 * end did not move.
 *
 * @param original - Where the end stood before the nudging
 */
const toNudgedAnchor = (
	node: RoutableNode,
	anchor: LayoutEdgeAnchor,
	original: Point,
	point: Point,
): LayoutEdgeAnchor => {
	if (point.x === original.x && point.y === original.y) {
		return anchor;
	}
	const axis = createSideAxis(anchor.side);
	return {
		side: anchor.side,
		t: calcSideRatio(node.bounds, axis.across(point), axis),
	};
};

/**
 * The obstacles an edge may run through: every hollow node's box but an end node's
 * own, and every other one covering or overlapping either end node's box, but for the
 * end nodes' own boxes and captions. What stands in a hollow end node is among them:
 * that node's own box already keeps its edges out.
 */
const listExcludedObstacles = (
	obstacles: readonly Obstacle[],
	source: RoutableNode,
	target: RoutableNode,
): Obstacle[] => {
	return obstacles.filter((obstacle) => {
		if (obstacle.ownerId === source.id || obstacle.ownerId === target.id) {
			return false;
		}
		return (
			obstacle.isHollow === true ||
			doRectsOverlap(obstacle.rect, source.bounds) ||
			doRectsOverlap(obstacle.rect, target.bounds)
		);
	});
};

/**
 * Route edges between boxes that stay where they stand: each edge gets an end on a
 * side of each of its two boxes and a right-angled route between them that enters no
 * box but its own ends' — not even there, past the stub each end runs straight out
 * along — nor any caption or other obstacle, and runs flush along none of their edges.
 * Running within {@link EDGE_ROUTE_MARGIN} of them or of the borders' sides costs it,
 * the nearer the dearer and much dearer within ROUTE_HUG_REACH of a box, and it
 * crosses and runs along the routes drawn before it as
 * little as it can. Edges are routed one by one in the order given, each against the
 * routes of the edges before it; then, up to REROUTE_PASSES times and as long as a
 * route changes, each route that one drawn after it runs along or crosses is taken
 * back, in the same order, and found again against all the others, so an early edge
 * gives way where a later one needed the room. The order still decides between
 * routes of equal cost.
 *
 * Once every edge is routed, parallel runs are spread GAP_LANE_SPACING apart where
 * there is room, or less in a tight channel, in an order that keeps routes running
 * together from crossing where they need not (see nudgeRoutes). A route's first and
 * last segments slide along their box sides too, within the stretch a layered layout
 * fans a side's ends over (EDGE_ANCHOR_FAN_RANGE), so the ends sharing a side stand up
 * to EDGE_END_SPACING apart. Then a jog is taken out where one of the two segments
 * either side of it can move onto the other's line, the two merging into one (see
 * nudgeRoutes). An end that moves gets its `t` rewritten, and one that does not
 * keeps it exactly. Spreading and straightening may bring a run nearer a box, caption
 * or border than {@link EDGE_ROUTE_MARGIN} (see nudgeRoutes). With hundreds of edges side
 * by side both stop after a certain amount of work (see NudgingLimits), and routes may then
 * stay on one another, or keep a jog, though there is room.
 *
 * Last, the label of each edge given one is placed on its finished route, the edges
 * taken in the order given, where its box covers as little of the nodes, their
 * captions and the obstacles as it can, then as few of the labels placed before it,
 * the other routes and the borders' outlines (see placeRouteLabels). Routing makes no
 * room for labels.
 *
 * Each end picks among, on every side of its box, the side's centre and the spot that
 * runs straight to the other box's centred end when the other box lies wholly beyond
 * the side; where two or more of the edges have their other box wholly beyond that
 * side of either box, also the spots GAP_LANE_SPACING either side of those two that
 * run straight between the two boxes with {@link EDGE_ROUTE_MARGIN} clear of every
 * other obstacle and border's side alongside, which lose a tie to the others, so a
 * second edge between two facing boxes runs straight beside the first. An end's stub
 * runs {@link EDGE_ROUTE_MARGIN} out, a bottom one past the box's caption first; to
 * the middle of a channel between its side and what faces it, where that is a few
 * margins wide at the most; and stops short of an obstacle straight ahead that is
 * nearer (see calcStubLength for the widths and how short). A box, caption or
 * obstacle covering or overlapping an edge's end box is no obstacle to that edge.
 *
 * A tied end (see LayoutEndTie) sits where it is tied, on whichever of the sides its tie
 * gives the route comes out cheapest from, and never slides; so running along the
 * straight way out of one costs a route leaving another tied end more
 * (`fixedOverlapPerPx`), as nothing parts the two afterwards.
 *
 * The stub of an end given an arrowhead runs ARROWHEAD_CLEARANCE past it where there is
 * room; and no run is spread or straightened onto the arrowhead, one the search put
 * across it being moved off it where there is room (see nudgeRoutes). The arrowheads of a
 * self loop's tied ends are kept off just so, though the loop itself is not routed.
 *
 * An edge whose two end boxes lie inside one of the borders stays strictly inside
 * the innermost such border where a route is found there, though a cheaper one runs
 * outside: it does not leave the frame its ends share to get round what stands
 * between them.
 *
 * A hollow node (`RoutableNode.isHollow`) is a frame: its box is an obstacle to the
 * edges ending on it alone, whose ends sit on its sides and leave outward, and every
 * other route runs through it; no label keeps off its box.
 *
 * Routes run on an orthogonal visibility graph (see buildRouteGraph), searched first
 * close around the two end boxes and further out only when no route is found there
 * (see EdgeRouter), so an edge takes the cheapest route near its ends even where a
 * cheaper one runs further out. Every edge is seen to, however long that takes: hundreds
 * of them between hundreds of boxes may take a minute.
 *
 * @param nodes - Every box an edge may end on or must go around, ids unique
 * @param edges - The edges to route, each between two different nodes; ends whose
 *   boxes overlap each other are routed but may well find no way. One given a `label`
 *   comes back with `labelPosition` and `labelOffset`
 * @param options - Rects to keep out of, frames to cross and run alongside sparingly,
 *   and lines already drawn
 * @returns The edges routed and the ids of those left without a route
 * @throws Error for a repeated node id, an edge naming a node not among `nodes`, a tie
 *   with no side or with a ratio out of range (see LayoutEndTie), an arrowhead with a
 *   size that is not a finite number of 0 or more, or a drawn path that is no
 *   right-angled line (see DrawnPath)
 */
export const routeEdgesAroundNodes = (
	nodes: readonly RoutableNode[],
	edges: readonly RoutableEdge[],
	options: EdgeRoutingOptions = {},
): EdgeRoutingResult => {
	const { edges: routed, unroutedEdgeIds } = routeEdgesCountingWork(
		nodes,
		edges,
		options,
		{ searchedStates: Infinity, buildWork: Infinity },
	);
	return { edges: routed, unroutedEdgeIds };
};

/** Where a routing stops, for a drawing too large to wait for; what it has begun is finished. */
export type RoutingLimits = {
	/**
	 * Once this many states are searched (EdgeRouter.searchedStateCount), the edges still to
	 * come are left without a route and none is routed again.
	 */
	searchedStates: number;
	/**
	 * Once building the graphs to search has come to this (see EdgeRouter.buildWork), no
	 * other is built: the edges that would need one are left without a route, or with the one
	 * they have, and those whose graph is at hand are still routed.
	 */
	buildWork: number;
};

/** What a routing comes to, the edges its limits left among `unroutedEdgeIds`. */
export type CountedEdgeRouting = EdgeRoutingResult & {
	/** The work it took; see EdgeRouter.workCount. */
	workCount: number;
};

/** routeEdgesAroundNodes, for a caller that weighs the work it takes. */
export const routeEdgesCountingWork = (
	nodes: readonly RoutableNode[],
	edges: readonly RoutableEdge[],
	options: EdgeRoutingOptions,
	limits: RoutingLimits,
): CountedEdgeRouting => {
	const nodeById = new Map<string, RoutableNode>();
	for (const node of nodes) {
		if (nodeById.has(node.id)) {
			throw new Error(`node ${node.id} is given twice`);
		}
		nodeById.set(node.id, node);
	}
	const requireNode = (id: string, edgeId: string): RoutableNode => {
		const node = nodeById.get(id);
		if (node === undefined) {
			throw new Error(`edge ${edgeId} names node ${id}, which is not given`);
		}
		return node;
	};
	const obstacleRects = [
		...nodes.flatMap((node) => [
			{
				rect: node.bounds,
				ownerId: node.id,
				isLabel: false,
				...(node.isHollow === true ? { isHollow: true as const } : {}),
			},
			...(node.labelBounds === undefined
				? []
				: [
						{
							rect: node.labelBounds,
							ownerId: node.id,
							isLabel: true,
						},
					]),
		]),
		...(options.obstacles ?? []).map((rect) => ({ rect, isLabel: false })),
	];
	const obstacles: Obstacle[] = obstacleRects.map((obstacle, index) => ({
		...obstacle,
		index,
		box: convertRectToBoundingBox(obstacle.rect),
	}));
	const borders = (options.borders ?? []).map(convertRectToBoundingBox);
	const drawnPaths = [...(options.drawnPaths ?? [])];
	drawnPaths.forEach(requireDrawnPath);
	edges.forEach((edge) => {
		requireEdgeEnds(edge, `edge ${edge.id}`);
	});

	const contendedSideKeys = listContendedSideKeys(
		edges.flatMap((edge) => {
			const source = requireNode(edge.sourceId, edge.id);
			const target = requireNode(edge.targetId, edge.id);
			return source === target ? [] : [{ source, target }];
		}),
	);
	const unroutedEdgeIds = new Set<string>();
	const prepared: PreparedEdge[] = [];
	for (const edge of edges) {
		const source = requireNode(edge.sourceId, edge.id);
		const target = requireNode(edge.targetId, edge.id);
		if (source === target) {
			unroutedEdgeIds.add(edge.id);
			drawnPaths.push(...listSelfLoopPaths(edge, source.bounds));
			continue;
		}
		const excluded = listExcludedObstacles(obstacles, source, target);
		const sharedBorder = findInnermostSharedBorder(
			options.borders ?? [],
			source,
			target,
		);
		const excludedSet = new Set(excluded);
		prepared.push({
			edge,
			sourceNode: source,
			targetNode: target,
			sourceBox: convertRectToBoundingBox(source.bounds),
			targetBox: convertRectToBoundingBox(target.bounds),
			...(sharedBorder === undefined ? {} : { sharedBorder }),
			excluded,
			sources: listEndCandidates(
				source,
				target,
				obstacles,
				excludedSet,
				borders,
				contendedSideKeys,
				{ tie: edge.sourceTie, arrowhead: edge.sourceArrowhead },
			),
			targets: listEndCandidates(
				target,
				source,
				obstacles,
				excludedSet,
				borders,
				contendedSideKeys,
				{ tie: edge.targetTie, arrowhead: edge.targetArrowhead },
			),
		});
	}
	const routedById = new Map<string, RoutedEdge>();
	let workCount = 0;
	if (prepared.length > 0) {
		const { origins, xs, ys } = collectOrigins(
			obstacles,
			borders,
			prepared,
			drawnPaths,
		);
		const router = new EdgeRouter(
			createRouteLines(
				toGridLines(xs),
				toGridLines(ys),
				borders,
				EDGE_ROUTE_MARGIN,
			),
			obstacles,
			origins,
			prepared,
			limits.buildWork,
		);
		for (const { points } of drawnPaths) {
			router.drawPath(points);
		}
		const toNudge: {
			edge: RoutableEdge;
			sourceNode: RoutableNode;
			targetNode: RoutableNode;
			routed: RoutedEdge;
			route: RouteToNudge;
			sourcePoint: Point;
			targetPoint: Point;
		}[] = [];
		const routedByEdge = new Map<PreparedEdge, RoutedEdge>();
		for (const edgeToRoute of prepared) {
			const routed =
				router.searchedStateCount < limits.searchedStates
					? router.route(edgeToRoute)
					: undefined;
			if (routed === undefined) {
				unroutedEdgeIds.add(edgeToRoute.edge.id);
				continue;
			}
			routedByEdge.set(edgeToRoute, routed);
		}
		const rerouteWorkLimit =
			router.workCount +
			Math.max(router.workCount * REROUTE_WORK_SHARE, REROUTE_WORK_FLOOR);
		for (let pass = 0; pass < REROUTE_PASSES; pass += 1) {
			let hasChanged = false;
			for (const [edgeToRoute, routed] of routedByEdge) {
				if (
					router.workCount >= rerouteWorkLimit ||
					router.searchedStateCount >= limits.searchedStates
				) {
					break;
				}
				if (!router.isOvertaken(edgeToRoute.edge)) {
					continue;
				}
				const rerouted = router.reroute(edgeToRoute) ?? routed;
				if (!isSameRoute(rerouted, routed)) {
					hasChanged = true;
					routedByEdge.set(edgeToRoute, rerouted);
				}
			}
			if (!hasChanged) {
				break;
			}
		}
		workCount = router.workCount;
		for (const [edgeToRoute, routed] of routedByEdge) {
			const { edge, sourceNode, targetNode } = edgeToRoute;
			const excludedSet = new Set(edgeToRoute.excluded);
			const walls = obstacles.filter((obstacle) => !excludedSet.has(obstacle));
			const sourcePoint = calcAnchorPoint(sourceNode.bounds, routed.source);
			const targetPoint = calcAnchorPoint(targetNode.bounds, routed.target);
			toNudge.push({
				edge,
				sourceNode,
				targetNode,
				routed,
				route: {
					path: [
						{ ...sourcePoint },
						...routed.points.map((point) => ({ ...point })),
						{ ...targetPoint },
					],
					walls: walls.map(({ box }) => box),
					source: toRouteEnd(
						sourceNode,
						routed.source,
						sourcePoint,
						walls,
						edge.sourceTie !== undefined,
						edge.sourceArrowhead,
					),
					target: toRouteEnd(
						targetNode,
						routed.target,
						targetPoint,
						walls,
						edge.targetTie !== undefined,
						edge.targetArrowhead,
					),
				},
				sourcePoint,
				targetPoint,
			});
		}
		nudgeRoutes(
			[...toNudge.map(({ route }) => route), ...drawnPaths.map(toDrawnRoute)],
			borders,
		);
		const placements = placeRouteLabels(
			[
				...toNudge.map(({ edge, route }) => ({
					path: route.path,
					label: edge.label,
					sourceArrowhead: edge.sourceArrowhead,
					targetArrowhead: edge.targetArrowhead,
				})),
				...drawnPaths.map(({ points }) => ({ path: points, label: undefined })),
			],
			obstacles
				.filter(({ isHollow }) => isHollow !== true)
				.map(({ rect }) => rect),
			options.borders ?? [],
		);
		toNudge.forEach(
			(
				{ sourceNode, targetNode, routed, route, sourcePoint, targetPoint },
				index,
			) => {
				const { path } = route;
				const placement = placements[index];
				routedById.set(routed.id, {
					...routed,
					source: toNudgedAnchor(
						sourceNode,
						routed.source,
						sourcePoint,
						path[0],
					),
					target: toNudgedAnchor(
						targetNode,
						routed.target,
						targetPoint,
						path[path.length - 1],
					),
					points: path.slice(1, -1),
					...(placement === undefined
						? {}
						: {
								labelPosition: placement.position,
								labelOffset: placement.offset,
							}),
				});
			},
		);
	}
	return {
		edges: edges.flatMap(({ id }) => {
			const routed = routedById.get(id);
			return routed === undefined ? [] : [routed];
		}),
		unroutedEdgeIds: edges
			.filter(({ id }) => unroutedEdgeIds.has(id))
			.map(({ id }) => id),
		workCount,
	};
};
