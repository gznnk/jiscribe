import type { Rect } from "@jiscribe/geometry";

import type { DagreRankItem } from "./runDagre";
import type {
	LaidOutEdge,
	LaidOutNode,
	LayoutGraphEdge,
	LayoutGraphNode,
} from "./types";
import { growByVisualMargin, readVisualMargin } from "./visualMargin";
import { calcAnchorPoint } from "../shared/calcAnchorPoint";
import { isSameCoordinate } from "../shared/coordinate";
import { type EdgeEnds, listTiedSpots } from "../shared/edgeEnds";
import { ARROWHEAD_CLEARANCE, GAP_LANE_SPACING } from "../shared/edgeSpacing";
import type { LayoutAxis } from "../shared/LayoutAxis";
import { toSideKey } from "../shared/layoutSides";
import type { LayoutArrowhead, LayoutSide } from "../shared/types";

/**
 * More room in px kept beside a node in its rank, on top of its visual margin: before it
 * across the rank axis (`start`) and after it (`end`).
 */
export type SideRoom = { start: number; end: number };

/** The room kept beside each node that needs any, by its id. */
export type SideRooms = ReadonlyMap<string, SideRoom>;

/** Both rooms together, side by side for a node in both. */
export const addSideRooms = (
	rooms: SideRooms,
	otherRooms: SideRooms,
): SideRooms => {
	const sums = new Map(rooms);
	for (const [id, { start, end }] of otherRooms) {
		const room = rooms.get(id) ?? { start: 0, end: 0 };
		sums.set(id, { start: room.start + start, end: room.end + end });
	}
	return sums;
};

/** The nodes with their visual margins grown by the rooms, for what places them. */
export const growVisualMargins = (
	nodes: readonly LayoutGraphNode[],
	rooms: SideRooms,
	{ acrossStartSide, acrossEndSide }: LayoutAxis,
): readonly LayoutGraphNode[] =>
	rooms.size === 0
		? nodes
		: nodes.map((node) => {
				const room = rooms.get(node.id);
				const { visualMargin } = node;
				return room === undefined
					? node
					: {
							...node,
							visualMargin: {
								...visualMargin,
								[acrossStartSide]:
									readVisualMargin(visualMargin, acrossStartSide) + room.start,
								[acrossEndSide]:
									readVisualMargin(visualMargin, acrossEndSide) + room.end,
							},
						};
			});

/**
 * How far off a side the first route along it has to stay for the arrowheads there.
 *
 * @param arrowheadLength - The longest arrowhead's, 0 for none
 */
const calcSideClearance = (arrowheadLength: number): number =>
	arrowheadLength === 0
		? GAP_LANE_SPACING
		: arrowheadLength + ARROWHEAD_CLEARANCE;

/**
 * The room for the arrowheads that may end up between two boxes of one rank: on each
 * side toward its neighbours that a tie gives, unless the tie gives both of the sides
 * facing the ranks as well, what has to stay clear there (see calcSideClearance) beyond
 * half the node spacing.
 */
export const calcArrowheadRooms = (
	edges: readonly LayoutGraphEdge[],
	nodeSpacing: number,
	{ aheadSide, behindSide, acrossStartSide, acrossEndSide }: LayoutAxis,
): SideRooms => {
	const rooms = new Map<string, SideRoom>();
	const addRoom = (
		nodeId: string,
		tie: EdgeEnds["sourceTie"],
		arrowhead: EdgeEnds["sourceArrowhead"],
	): void => {
		if (
			tie === undefined ||
			(tie[aheadSide] !== undefined && tie[behindSide] !== undefined)
		) {
			return;
		}
		const excess = calcSideClearance(arrowhead?.length ?? 0) - nodeSpacing / 2;
		if (excess <= 0) {
			return;
		}
		const room = rooms.get(nodeId) ?? { start: 0, end: 0 };
		const roomOn = (side: LayoutSide, most: number): number =>
			tie[side] === undefined ? most : Math.max(most, excess);
		rooms.set(nodeId, {
			start: roomOn(acrossStartSide, room.start),
			end: roomOn(acrossEndSide, room.end),
		});
	};
	for (const edge of edges) {
		addRoom(edge.sourceId, edge.sourceTie, edge.sourceArrowhead);
		addRoom(edge.targetId, edge.targetTie, edge.targetArrowhead);
	}
	return rooms;
};

/** A stretch of a route that runs along the rank axis. */
type AlongRun = { across: number; start: number; end: number };

/**
 * Every stretch of the routes along the rank axis, and the longest arrowhead on each side
 * of a box that has one, a self loop's tied ends included, by toSideKey.
 */
const readRoutes = (
	laidOutEdges: readonly LaidOutEdge[],
	edgeById: ReadonlyMap<string, LayoutGraphEdge>,
	boundsById: ReadonlyMap<string, Rect>,
	axis: LayoutAxis,
): { runs: AlongRun[]; arrowheadLengths: ReadonlyMap<string, number> } => {
	const runs: AlongRun[] = [];
	const arrowheadLengths = new Map<string, number>();
	const noteArrowhead = (
		nodeId: string,
		side: LayoutSide,
		arrowhead: LayoutArrowhead | undefined,
	): void => {
		if (arrowhead !== undefined) {
			const key = toSideKey(nodeId, side);
			arrowheadLengths.set(
				key,
				Math.max(arrowheadLengths.get(key) ?? 0, arrowhead.length),
			);
		}
	};
	for (const edge of edgeById.values()) {
		if (edge.sourceId === edge.targetId) {
			for (const { side, arrowhead } of [
				...listTiedSpots(edge.sourceTie, edge.sourceArrowhead),
				...listTiedSpots(edge.targetTie, edge.targetArrowhead),
			]) {
				noteArrowhead(edge.sourceId, side, arrowhead);
			}
		}
	}
	for (const { id, source, target, points } of laidOutEdges) {
		const edge = edgeById.get(id) as LayoutGraphEdge;
		noteArrowhead(edge.sourceId, source.side, edge.sourceArrowhead);
		noteArrowhead(edge.targetId, target.side, edge.targetArrowhead);
		const path = [
			calcAnchorPoint(boundsById.get(edge.sourceId) as Rect, source),
			...points,
			calcAnchorPoint(boundsById.get(edge.targetId) as Rect, target),
		];
		path.slice(1).forEach((to, index) => {
			const from = path[index];
			if (isSameCoordinate(axis.across(from), axis.across(to))) {
				runs.push({
					across: axis.across(from),
					start: Math.min(axis.along(from), axis.along(to)),
					end: Math.max(axis.along(from), axis.along(to)),
				});
			}
		});
	}
	return { runs, arrowheadLengths };
};

/** The most of the stretches that stand side by side anywhere; ones that only meet end to end do not. */
const countMostAbreast = (
	stretches: readonly Pick<AlongRun, "start" | "end">[],
): number => {
	const steps = stretches
		.flatMap(({ start, end }) => [
			{ along: start, change: 1 },
			{ along: end, change: -1 },
		])
		.sort((a, b) => a.along - b.along || a.change - b.change);
	let count = 0;
	let most = 0;
	for (const { change } of steps) {
		count += change;
		most = Math.max(most, count);
	}
	return most;
};

/**
 * The room missing between the boxes of one rank for the routes a layout runs through
 * there. Between two neighbours, each with its visual margin, there has to be a lane
 * (GAP_LANE_SPACING) between every two of the routes running abreast beside them, and
 * off either box as much as its arrowheads take on that side (see calcSideClearance);
 * what is missing goes half to each of the two. A gap no route runs through needs none.
 *
 * @param laidOut - The boxes where they stand, and every edge's route
 * @param ranks - What stands on each rank, in order (see DagreResult.ranks)
 * @param nodes - The nodes as given, without any room kept beside them so far
 * @param edges - The edges as given
 */
export const calcLackingRooms = (
	laidOut: {
		nodes: readonly LaidOutNode[];
		edges: readonly LaidOutEdge[];
	},
	ranks: readonly (readonly DagreRankItem[])[],
	nodes: readonly LayoutGraphNode[],
	edges: readonly LayoutGraphEdge[],
	axis: LayoutAxis,
): SideRooms => {
	const marginById = new Map(
		nodes.map(({ id, visualMargin }) => [id, visualMargin] as const),
	);
	const boundsById = new Map(
		laidOut.nodes.map(({ id, bounds }) => [id, bounds] as const),
	);
	const { runs, arrowheadLengths } = readRoutes(
		laidOut.edges,
		new Map(edges.map((edge) => [edge.id, edge] as const)),
		boundsById,
		axis,
	);
	const rooms = new Map<string, SideRoom>();
	const addRoom = (nodeId: string, { start, end }: SideRoom): void => {
		const room = rooms.get(nodeId) ?? { start: 0, end: 0 };
		rooms.set(nodeId, { start: room.start + start, end: room.end + end });
	};
	for (const items of ranks) {
		const boxes = items.flatMap((item) =>
			item.kind === "node"
				? [
						{
							id: item.id,
							grown: growByVisualMargin(
								boundsById.get(item.id) as Rect,
								marginById.get(item.id),
							),
						},
					]
				: [],
		);
		boxes.slice(1).forEach((after, index) => {
			const before = boxes[index];
			const gapStart =
				axis.acrossStart(before.grown) + axis.acrossExtent(before.grown);
			const gapEnd = axis.acrossStart(after.grown);
			const start = Math.min(
				axis.alongStart(before.grown),
				axis.alongStart(after.grown),
			);
			const end = Math.max(
				axis.alongStart(before.grown) + axis.alongExtent(before.grown),
				axis.alongStart(after.grown) + axis.alongExtent(after.grown),
			);
			const abreast = countMostAbreast(
				runs.flatMap((run) => {
					const besideBoxes = {
						start: Math.max(run.start, start),
						end: Math.min(run.end, end),
					};
					return run.across > gapStart &&
						run.across < gapEnd &&
						besideBoxes.start < besideBoxes.end
						? [besideBoxes]
						: [];
				}),
			);
			if (abreast === 0) {
				return;
			}
			const clearanceOn = (nodeId: string, side: LayoutSide): number =>
				calcSideClearance(arrowheadLengths.get(toSideKey(nodeId, side)) ?? 0);
			const lacking =
				clearanceOn(before.id, axis.acrossEndSide) +
				(abreast - 1) * GAP_LANE_SPACING +
				clearanceOn(after.id, axis.acrossStartSide) -
				(gapEnd - gapStart);
			if (lacking > 0) {
				addRoom(before.id, { start: 0, end: lacking / 2 });
				addRoom(after.id, { start: lacking / 2, end: 0 });
			}
		});
	}
	return rooms;
};
