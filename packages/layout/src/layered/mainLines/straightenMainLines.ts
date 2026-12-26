import { type SlotColumn, createSlotColumns } from "./createSlotColumns";
import { findMainLines } from "./findMainLines";
import { type RankSlot, listRankSlots } from "./listRankSlots";
import { moveSlots } from "./moveSlots";
import { type SlotColumnLinks, placeSlotColumns } from "./placeSlotColumns";
import { listContainerSidePairs, listStraightPairs, pairUp } from "./slotPairs";
import type { LayoutAxis } from "../../shared/LayoutAxis";
import type { DagreResult } from "../runDagre";
import { splitLayoutGraph } from "../splitLayoutGraph";
import type { LayoutGraphEdge, LayoutGraphNode } from "../types";

/**
 * The columns each route joins, both ways, from one row that holds a box to the next:
 * later stages read a route's points on those rows alone (see readSlotColumns). A
 * slot on a row between them, where it has a column of its own, is joined to the two
 * around it, but not they to it, so that it follows them.
 */
const linkColumns = (
	routes: Iterable<readonly RankSlot[]>,
	isNodeRow: (row: number) => boolean,
	columnOf: (slot: RankSlot) => SlotColumn,
): SlotColumnLinks => {
	const links = new Map<SlotColumn, SlotColumn[]>();
	const link = (from: RankSlot, to: RankSlot): void => {
		const column = columnOf(from);
		if (column === columnOf(to)) {
			return;
		}
		const linked = links.get(column);
		if (linked === undefined) {
			links.set(column, [columnOf(to)]);
		} else {
			linked.push(columnOf(to));
		}
	};
	for (const slots of routes) {
		let previous = slots[0];
		let between: RankSlot[] = [];
		for (const slot of slots.slice(1)) {
			if (!isNodeRow(slot.row)) {
				between.push(slot);
				continue;
			}
			link(previous, slot);
			link(slot, previous);
			for (const passed of between) {
				const column = columnOf(passed);
				if (column !== columnOf(previous) && column !== columnOf(slot)) {
					link(passed, previous);
					link(passed, slot);
				}
			}
			previous = slot;
			between = [];
		}
	}
	return links;
};

/**
 * Puts each main line of the drawing (see findMainLines) on one column: the centres of
 * its boxes and the points of its edges, moved across the ranks as far as the order of
 * each rank allows. Around them the other boxes of the same connected part are lined up
 * anew, the parts close up to each other (see closeUpParts), and every container closes in
 * on what it holds. What stays as dagre has it: the ranks and where they lie along the
 * flow, the order of each rank, and the least gap between neighbours. A part with no main
 * line keeps its shape, and is lined up anew when making room pushes it out of that.
 *
 * @param placed - Dagre's result; returned as it is when nothing in it has a main line
 * @param nodes - The nodes dagre was given
 * @param nodeSpacing - The gap in px dagre was told to keep between two boxes of a rank
 * @returns The result with the boxes, the containers and the routes' points moved, and
 *   `isOnMainLine` set on the edges a main line got straight
 */
export const straightenMainLines = (
	placed: DagreResult,
	nodes: readonly LayoutGraphNode[],
	nodeSpacing: number,
	axis: LayoutAxis,
): DagreResult => {
	const rankById = new Map(
		placed.ranks.flatMap((items, rank) =>
			items.flatMap((item) =>
				item.kind === "node" ? [[item.id, rank] as const] : [],
			),
		),
	);
	const parts = splitLayoutGraph({
		nodes: nodes.map(({ id }) => ({ id })),
		containers: [],
		edges: placed.edges.map(({ edge }) => edge),
	}).map((part) => {
		const nodeIds = part.nodes.map(({ id }) => id);
		return {
			nodeIds,
			edges: part.edges,
			mainLineEdges: findMainLines(nodeIds, part.edges, rankById).flat(),
		};
	});
	const mainLineEdges = parts.flatMap((part) => part.mainLineEdges);
	if (mainLineEdges.length === 0) {
		return placed;
	}

	const rankSlots = listRankSlots(placed, nodes, nodeSpacing, axis);
	const { rows, nodeSlots, routeSlots, containerSlots } = rankSlots;
	const slotsOf = (edge: LayoutGraphEdge): readonly RankSlot[] =>
		routeSlots.get(edge) as readonly RankSlot[];
	const containerSides = [...containerSlots.values()];
	const { columns, columnBySlot } = createSlotColumns(rows, [
		...listContainerSidePairs(containerSides),
		...mainLineEdges.map(slotsOf).flatMap(pairUp),
		// What dagre has straight already stays so.
		...listStraightPairs(routeSlots.values()),
	]);
	const columnOf = (slot: RankSlot): SlotColumn =>
		columnBySlot.get(slot) as SlotColumn;

	const nodeRows = new Set([...nodeSlots.values()].map(({ row }) => row));
	placeSlotColumns(
		columns,
		parts.map((part) => ({
			columns: new Set(
				[
					...part.nodeIds.map((id) => nodeSlots.get(id) as RankSlot),
					...part.edges.flatMap(slotsOf),
				].map(columnOf),
			),
			links: linkColumns(
				part.edges.map(slotsOf),
				(row) => nodeRows.has(row),
				columnOf,
			),
			lineColumns: new Set(part.mainLineEdges.flatMap(slotsOf).map(columnOf)),
		})),
		{
			start: new Set(
				containerSides.flatMap(({ start }) => start.map(columnOf)),
			),
			end: new Set(containerSides.flatMap(({ end }) => end.map(columnOf))),
		},
	);

	const straightEdges = new Set(
		mainLineEdges.filter((edge) => {
			const [source, ...others] = slotsOf(edge).map(columnOf);
			return others.every((column) => column === source);
		}),
	);
	const moved = moveSlots(
		placed,
		rankSlots,
		(slot) => columnOf(slot).across,
		axis,
	);
	return {
		...moved,
		edges: moved.edges.map((dagreEdge) =>
			straightEdges.has(dagreEdge.edge)
				? { ...dagreEdge, isOnMainLine: true }
				: dagreEdge,
		),
	};
};
