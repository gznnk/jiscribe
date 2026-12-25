import type { Rect } from "@jiscribe/geometry";

import type {
	LaidOutContainer,
	LaidOutNode,
	LayoutGraphContainer,
	LayoutGraphEdge,
	LayoutGraphNode,
} from "./types";
import { readVisualMargin } from "./visualMargin";
import {
	type CountedEdgeRouting,
	routeEdgesCountingWork,
} from "../routing/routeEdgesAroundNodes";
import type { DrawnPath, RoutableNode } from "../routing/types";

/**
 * How many states the routing may search (see EdgeRouter.searchedStateCount), for a
 * drawing too large to wait for: 300 boxes with four edges to every three can take almost
 * that many, in some thirteen seconds; past it the last edges are left without a route.
 * The states of the graph searched are not counted: that of 1,300 boxes has as many, but is
 * built within a few seconds, however few edges are routed on it.
 */
const ROUTING_SEARCH_LIMIT = 20_000_000;

/** The caption hung below a box, as its visual margin tells it; undefined for none. */
const calcCaptionBounds = (
	bounds: Rect,
	margin: LayoutGraphNode["visualMargin"],
): Rect | undefined => {
	const height = readVisualMargin(margin, "bottom");
	if (height === 0) {
		return undefined;
	}
	const left = readVisualMargin(margin, "left");
	return {
		x: bounds.x - left,
		y: bounds.y + bounds.height,
		width: bounds.width + left + readVisualMargin(margin, "right"),
		height,
	};
};

/** The band below the top edge of each container that its title takes. */
const listTitleBands = (
	laidOutContainers: readonly LaidOutContainer[],
	containers: readonly LayoutGraphContainer[],
): Rect[] => {
	const titleHeightById = new Map(
		containers.map(({ id, titleHeight = 0 }) => [id, titleHeight] as const),
	);
	return laidOutContainers.flatMap(({ id, bounds }) => {
		const height = Math.min(titleHeightById.get(id) as number, bounds.height);
		return height > 0 ? [{ ...bounds, height }] : [];
	});
};

/**
 * Routes, around the boxes as the ranks have placed them, the edges the ranks' own
 * routes cannot take to where they are tied (see LayoutEndTie): each end on whichever of
 * its tie's sides the route comes out best from, or on any side for a free one, and
 * every route clear of the boxes, their captions, the containers' title bands and the
 * other edges' labels. The gaps are not widened for them here (see calcLackingRooms).
 *
 * @param edges - The edges to route; a self loop among them comes back unrouted, the
 *   arrowheads of its tied ends kept clear, and so do those the routing comes to only once it
 *   has searched ROUTING_SEARCH_LIMIT states
 * @param laidOut - The boxes and the containers where they stand in the end
 * @param nodeById - The nodes as given, for their captions and anchor ranges
 * @param containers - The containers as given, for the heights of their titles and
 *   whether a frame is drawn around them
 * @param drawn - The finished routes of all the other edges, and the boxes of their labels
 */
export const routeTiedEdges = (
	edges: readonly LayoutGraphEdge[],
	laidOut: {
		nodes: readonly LaidOutNode[];
		containers: readonly LaidOutContainer[];
	},
	nodeById: ReadonlyMap<string, LayoutGraphNode>,
	containers: readonly LayoutGraphContainer[],
	drawn: { paths: readonly DrawnPath[]; labelBoxes: readonly Rect[] },
): CountedEdgeRouting => {
	const frameIds = new Set(
		containers.filter(({ isShape = true }) => isShape).map(({ id }) => id),
	);
	return routeEdgesCountingWork(
		laidOut.nodes.map(({ id, bounds }): RoutableNode => {
			const { visualMargin, anchorRanges, anchorBodyRanges } = nodeById.get(
				id,
			) as LayoutGraphNode;
			const labelBounds = calcCaptionBounds(bounds, visualMargin);
			return {
				id,
				bounds,
				...(labelBounds !== undefined ? { labelBounds } : {}),
				...(anchorRanges !== undefined ? { anchorRanges } : {}),
				...(anchorBodyRanges !== undefined ? { anchorBodyRanges } : {}),
			};
		}),
		edges,
		{
			obstacles: [
				...listTitleBands(laidOut.containers, containers),
				...drawn.labelBoxes,
			],
			borders: laidOut.containers
				.filter(({ id }) => frameIds.has(id))
				.map(({ bounds }) => bounds),
			drawnPaths: drawn.paths,
		},
		ROUTING_SEARCH_LIMIT,
	);
};
