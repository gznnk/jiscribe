import { type Rect, doRectsOverlap } from "@jiscribe/geometry";

import type { DagreResult } from "./runDagre";
import type { LayoutGraphEdge, LayoutGraphNode } from "./types";
import { growByVisualMargin, readVisualMargin } from "./visualMargin";

/**
 * Line the boxes of a rank up on their top edges instead of their centres, on the ranks
 * holding a box an edge is tied to a place of: an ER table's title bar then stands in one
 * line with its neighbours'. A box an edge running between the ranks ends on stays where it
 * is, as the edge has its route already. The others go up to the topmost top edge among
 * themselves, and so stay within the room the rank takes, except for one that there
 *
 * - would run into such a route or its label, which may bend beside a low box
 * - would reach past the top of the others with its visual margin
 *
 * Only for ranks running up or down, and only after every stage that tells ranks apart by
 * the boxes' centres (see RowIndex).
 *
 * @param placed - The boxes in it are moved
 * @param nodeById - Every node of `placed`, for its visual margin
 * @param edgesBetweenRanks - The edges that have their route already
 * @param otherEdges - The rest, self loops among them
 * @param drawnBetweenRanks - Boxes around each segment and label of the routes there are
 */
export const alignTiedTops = (
	placed: DagreResult,
	nodeById: ReadonlyMap<string, LayoutGraphNode>,
	edgesBetweenRanks: readonly LayoutGraphEdge[],
	otherEdges: readonly LayoutGraphEdge[],
	drawnBetweenRanks: readonly Rect[],
): void => {
	const settledIds = new Set(
		edgesBetweenRanks.flatMap(({ sourceId, targetId }) => [sourceId, targetId]),
	);
	const tiedIds = new Set(
		otherEdges.flatMap(({ sourceId, targetId, sourceTie, targetTie }) => [
			...(sourceTie === undefined ? [] : [sourceId]),
			...(targetTie === undefined ? [] : [targetId]),
		]),
	);
	const boundsById = new Map(
		placed.nodes.map(({ id, bounds }) => [id, bounds] as const),
	);
	for (const rank of placed.ranks) {
		const boxes = rank.flatMap((item) =>
			item.kind === "node" && !settledIds.has(item.id)
				? [
						{
							id: item.id,
							bounds: boundsById.get(item.id) as Rect,
							margin: nodeById.get(item.id)?.visualMargin,
						},
					]
				: [],
		);
		if (!boxes.some(({ id }) => tiedIds.has(id))) {
			continue;
		}
		const top = Math.min(...boxes.map(({ bounds }) => bounds.y));
		const rankTop = Math.min(
			...boxes.map(
				({ bounds, margin }) => bounds.y - readVisualMargin(margin, "top"),
			),
		);
		for (const { bounds, margin } of boxes) {
			const moved = growByVisualMargin({ ...bounds, y: top }, margin);
			if (
				moved.y >= rankTop &&
				!drawnBetweenRanks.some((drawn) => doRectsOverlap(moved, drawn))
			) {
				bounds.y = top;
			}
		}
	}
};
