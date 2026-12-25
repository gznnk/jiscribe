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
	type RoutingLimits,
	routeEdgesCountingWork,
} from "../routing/routeEdgesAroundNodes";
import type { DrawnPath, RoutableNode } from "../routing/types";

/**
 * For a drawing too large to wait for: past either, some of the last edges are left without
 * a route. Some fifteen seconds' worth of each. What searches the most states is many
 * edges: 300 boxes with 400 of them can take more than this. What builds the most is many
 * sets of obstacles to leave out, hundreds of boxes in dozens of titled frames with next to
 * no gaps, as most ends then have a title or a label over their box; the one graph that
 * edges with nothing over their boxes share takes under a third of this at 1,300 boxes.
 */
const ROUTING_LIMITS: RoutingLimits = {
	searchedStates: 20_000_000,
	buildWork: 1_000_000_000,
};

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
 *   arrowheads of its tied ends kept clear, and so do those the routing leaves past
 *   ROUTING_LIMITS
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
		ROUTING_LIMITS,
	);
};
