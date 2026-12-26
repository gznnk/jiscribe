import { ColumnGroups } from "./ColumnGroups";
import { hasTiedEnd } from "../../shared/edgeEnds";
import type { LayoutAxis } from "../../shared/LayoutAxis";
import { listTiedNodeIds } from "../listTiedNodeIds";
import {
	type SlotColumn,
	createSlotColumns,
} from "../mainLines/createSlotColumns";
import { type RankSlot, listRankSlots } from "../mainLines/listRankSlots";
import { moveSlots } from "../mainLines/moveSlots";
import { openGaps } from "../mainLines/openGaps";
import {
	listContainerSidePairs,
	listStraightPairs,
} from "../mainLines/slotPairs";
import type { DagreResult } from "../runDagre";
import type { LayoutGraphEdge, LayoutGraphNode } from "../types";

/**
 * How far a box may be moved, and two may stand off one line to be put on it, as a share
 * of their extent across the ranks.
 */
const ALIGNMENT_REACH = 0.5;

/** A box that can be put on one line with others. */
type AlignableBox = {
	id: string;
	/** The column its slot is in. */
	column: SlotColumn;
	/** The px from the column to what of the box is lined up. */
	offset: number;
	/** Its extent times ALIGNMENT_REACH, in px. */
	reach: number;
};

/** Two boxes of different ranks that nearly stand on one line. */
type NearPair = {
	boxes: readonly [AlignableBox, AlignableBox];
	/** How far in px they stand off it. */
	distance: number;
	isLinked: boolean;
};

const listNearPairs = (
	boxes: readonly AlignableBox[],
	isLinked: (id: string, otherId: string) => boolean,
): NearPair[] => {
	const placeOf = ({ column, offset }: AlignableBox): number =>
		column.across + offset;
	const sorted = [...boxes].sort((a, b) => placeOf(a) - placeOf(b));
	const pairs: NearPair[] = [];
	sorted.forEach((box, index) => {
		for (let at = index + 1; at < sorted.length; at += 1) {
			const other = sorted[at];
			const distance = placeOf(other) - placeOf(box);
			if (distance > box.reach) {
				break;
			}
			// Never two of one rank, which stand further apart than ALIGNMENT_REACH allows.
			if (distance <= other.reach) {
				pairs.push({
					boxes: [box, other],
					distance,
					isLinked: isLinked(box.id, other.id),
				});
			}
		}
	});
	return pairs;
};

/**
 * Puts boxes of different ranks that nearly stand on one line across the ranks on one
 * line, among the boxes an edge is tied to a place of. No main line follows such an edge
 * (see straightenMainLines), so nothing else sets these boxes straight: an ER diagram's
 * tables would stand a little off each other from rank to rank. Lined up are their
 * centres, or in a sideways flow their top edges, where a table has its title bar.
 *
 * The pairs an edge joins come first, then the nearest. One is passed over where a rank
 * could not keep its order and gaps, or a box would be moved by more than ALIGNMENT_REACH
 * of its extent. The boxes, routes and containers around them are moved as little as that
 * takes; a route that ran straight and is not tied stays so. Before all that the gaps are
 * opened, and how far a box is moved counts from there.
 *
 * @param placed - Returned as it is where no edge is tied
 * @param nodes - The nodes dagre was given
 * @param edges - Every edge of the graph, for its ties: a self loop, which `placed` leaves
 *   out, ties its box too
 * @param nodeSpacing - The gap in px dagre was told to keep between two boxes of a rank
 */
export const alignTiedColumns = (
	placed: DagreResult,
	nodes: readonly LayoutGraphNode[],
	edges: readonly LayoutGraphEdge[],
	nodeSpacing: number,
	axis: LayoutAxis,
): DagreResult => {
	const tiedIds = listTiedNodeIds(edges);
	if (tiedIds.size === 0) {
		return placed;
	}
	const rankSlots = listRankSlots(placed, nodes, nodeSpacing, axis);
	const { rows, nodeSlots, routeSlots, containerSlots } = rankSlots;
	const { columns, columnBySlot } = createSlotColumns(rows, [
		...listContainerSidePairs(containerSlots.values()),
		...listStraightPairs(
			[...routeSlots].flatMap(([edge, slots]) =>
				hasTiedEnd(edge) ? [] : [slots],
			),
		),
	]);
	// Dagre leaves no room for the title bands in a sideways flow.
	openGaps(columns);
	const columnOf = (slot: RankSlot): SlotColumn =>
		columnBySlot.get(slot) as SlotColumn;
	const boxes = placed.nodes.map(({ id, bounds }): AlignableBox => {
		const extent = axis.acrossExtent(bounds);
		return {
			id,
			column: columnOf(nodeSlots.get(id) as RankSlot),
			offset: axis.acrossStartSide === "top" ? -extent / 2 : 0,
			reach: extent * ALIGNMENT_REACH,
		};
	});
	const reachByColumn = new Map<SlotColumn, number>();
	for (const { column, reach } of boxes) {
		reachByColumn.set(
			column,
			Math.min(reach, reachByColumn.get(column) ?? Infinity),
		);
	}
	const groups = new ColumnGroups(
		columns,
		(column) => reachByColumn.get(column) ?? Infinity,
	);
	const linkedIds = new Map<string, Set<string>>();
	for (const { sourceId, targetId } of edges) {
		linkedIds.set(
			sourceId,
			(linkedIds.get(sourceId) ?? new Set()).add(targetId),
		);
	}
	const isLinked = (id: string, otherId: string): boolean =>
		linkedIds.get(id)?.has(otherId) === true ||
		linkedIds.get(otherId)?.has(id) === true;
	const pairs = listNearPairs(
		boxes.filter(({ id }) => tiedIds.has(id)),
		isLinked,
	).sort(
		(a, b) =>
			Number(b.isLinked) - Number(a.isLinked) || a.distance - b.distance,
	);
	for (const {
		boxes: [box, other],
	} of pairs) {
		groups.join(box.column, other.column, box.offset - other.offset);
	}
	const acrossByColumn = groups.place();
	return moveSlots(
		placed,
		rankSlots,
		(slot) => acrossByColumn.get(columnOf(slot)) as number,
		axis,
	);
};
