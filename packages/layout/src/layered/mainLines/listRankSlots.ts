import type { Rect } from "@jiscribe/geometry";

import { EDGE_SLOT_SPACING } from "../../shared/edgeSpacing";
import type { LayoutAxis } from "../../shared/LayoutAxis";
import type { DagreContainer, DagreEdge, DagreResult } from "../runDagre";
import type { LayoutGraphEdge, LayoutGraphNode } from "../types";
import { readVisualMargin } from "../visualMargin";

/** What takes room on a rank: a box, a route passing it, or a side of a container. */
export type RankSlot = {
	/** The rank, as an index into {@link RankSlots.rows}. */
	row: number;
	/**
	 * Where it stands across the ranks, in px: the centre of a box (its visual margin
	 * left out), the point of a route, the edge of a container.
	 */
	across: number;
	/** How far in px it reaches from there toward the row's start. */
	reachBefore: number;
	/** How far in px it reaches from there toward the row's end. */
	reachAfter: number;
	/** Distance in px two slots of its kind keep; two of different kinds keep the mean of theirs. */
	spacing: number;
};

/** The slots of a container's two sides, one on each row it spans, in the rows' order. */
export type ContainerSlots = { start: RankSlot[]; end: RankSlot[] };

export type RankSlots = {
	/** The slots of each rank, in dagre's order (see DagreResult.ranks). */
	rows: readonly (readonly RankSlot[])[];
	/** Each box's slot, by the node's id. */
	nodeSlots: ReadonlyMap<string, RankSlot>;
	/**
	 * Each edge's slots, one for each point of its route (see DagreEdge.points): the
	 * source box's own, one on every row between the two boxes, the target box's own.
	 */
	routeSlots: ReadonlyMap<LayoutGraphEdge, readonly RankSlot[]>;
	/** Each container's slots, by its id. */
	containerSlots: ReadonlyMap<string, ContainerSlots>;
};

/**
 * Dagre's result as the slots of its ranks, each with the room it takes: what the slot
 * columns are joined from (see createSlotColumns).
 *
 * @param placed - Dagre's result, as it was or with its slots moved since (see moveSlots)
 * @param nodes - The nodes dagre was given, for their visual margins
 * @param nodeSpacing - The gap in px dagre was told to keep between two boxes of a rank
 */
export const listRankSlots = (
	placed: DagreResult,
	nodes: readonly LayoutGraphNode[],
	nodeSpacing: number,
	axis: LayoutAxis,
): RankSlots => {
	const nodeById = new Map(nodes.map((node) => [node.id, node] as const));
	const boundsById = new Map(
		placed.nodes.map(({ id, bounds }) => [id, bounds] as const),
	);
	const containerById = new Map(
		placed.containers.map((container) => [container.id, container] as const),
	);
	const dagreEdges = new Map(
		placed.edges.map((dagreEdge) => [dagreEdge.edge, dagreEdge] as const),
	);
	const nodeSlots = new Map<string, RankSlot>();
	const passingSlots = new Map(
		placed.edges.map(({ edge }) => [edge, [] as RankSlot[]] as const),
	);
	const containerSlots = new Map(
		placed.containers.map(
			({ id }) => [id, { start: [], end: [] } as ContainerSlots] as const,
		),
	);
	const rows = placed.ranks.map((items, row) =>
		items.map((item): RankSlot => {
			switch (item.kind) {
				case "node": {
					const bounds = boundsById.get(item.id) as Rect;
					const margin = nodeById.get(item.id)?.visualMargin;
					const halfExtent = axis.acrossExtent(bounds) / 2;
					const slot = {
						row,
						across: axis.acrossCentre(bounds),
						reachBefore:
							halfExtent + readVisualMargin(margin, axis.acrossStartSide),
						reachAfter:
							halfExtent + readVisualMargin(margin, axis.acrossEndSide),
						spacing: nodeSpacing,
					};
					nodeSlots.set(item.id, slot);
					return slot;
				}
				case "route": {
					const { edge, points, labelIndex } = dagreEdges.get(
						item.edge,
					) as DagreEdge;
					const halfExtent =
						edge.label !== undefined && item.pointIndex === labelIndex
							? axis.acrossSize(edge.label) / 2
							: 0;
					const slot = {
						row,
						across: axis.across(points[item.pointIndex]),
						reachBefore: halfExtent,
						reachAfter: halfExtent,
						spacing: EDGE_SLOT_SPACING,
					};
					(passingSlots.get(edge) as RankSlot[])[item.pointIndex - 1] = slot;
					return slot;
				}
				case "containerStart": {
					const { bounds, titleHeight, hasTitleRoom } = containerById.get(
						item.id,
					) as DagreContainer;
					const titleReach = axis.acrossStartSide === "top" ? titleHeight : 0;
					const slot = {
						row,
						across: axis.acrossStart(bounds) - (hasTitleRoom ? 0 : titleReach),
						reachBefore: 0,
						reachAfter: titleReach,
						spacing: EDGE_SLOT_SPACING,
					};
					(containerSlots.get(item.id) as ContainerSlots).start.push(slot);
					return slot;
				}
				case "containerEnd": {
					const { bounds } = containerById.get(item.id) as DagreContainer;
					const slot = {
						row,
						across: axis.acrossStart(bounds) + axis.acrossExtent(bounds),
						reachBefore: 0,
						reachAfter: 0,
						spacing: EDGE_SLOT_SPACING,
					};
					(containerSlots.get(item.id) as ContainerSlots).end.push(slot);
					return slot;
				}
			}
		}),
	);
	const routeSlots = new Map(
		[...passingSlots].map(
			([edge, slots]) =>
				[
					edge,
					[
						nodeSlots.get(edge.sourceId) as RankSlot,
						...slots,
						nodeSlots.get(edge.targetId) as RankSlot,
					],
				] as const,
		),
	);
	return { rows, nodeSlots, routeSlots, containerSlots };
};
