import type { Point } from "@jiscribe/geometry";

import {
	type SlotColumn,
	type SlotPair,
	createSlotColumns,
} from "./createSlotColumns";
import { findMainLines } from "./findMainLines";
import { isStraightStep } from "./isStraightStep";
import {
	type ContainerSlots,
	type RankSlot,
	listRankSlots,
} from "./listRankSlots";
import { type SlotColumnLinks, placeSlotColumns } from "./placeSlotColumns";
import type { LayoutAxis } from "../../shared/LayoutAxis";
import type { DagreResult } from "../runDagre";
import { splitLayoutGraph } from "../splitLayoutGraph";
import type { LayoutGraphEdge, LayoutGraphNode } from "../types";

/** Every two slots next to each other in a run of them, the earlier row's first. */
const pairUp = (slots: readonly RankSlot[]): SlotPair[] =>
	slots
		.slice(1)
		.map((slot, index) =>
			slots[index].row < slot.row ? [slots[index], slot] : [slot, slots[index]],
		);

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

	const { rows, nodeSlots, routeSlots, containerSlots } = listRankSlots(
		placed,
		nodes,
		nodeSpacing,
		axis,
	);
	const slotsOf = (edge: LayoutGraphEdge): readonly RankSlot[] =>
		routeSlots.get(edge) as readonly RankSlot[];
	const containerSides = [...containerSlots.values()];
	const { columns, columnBySlot } = createSlotColumns(rows, [
		...containerSides.flatMap(({ start, end }) => [
			...pairUp(start),
			...pairUp(end),
		]),
		...mainLineEdges.map(slotsOf).flatMap(pairUp),
		// What dagre has straight already stays so.
		...[...routeSlots.values()]
			.flatMap(pairUp)
			.filter(([earlier, later]) =>
				isStraightStep(earlier.across, later.across),
			),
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

	/** Move the point as far as its slot's column was moved from where dagre put the slot. */
	const moveWithSlot = <P extends Point>(point: P, slot: RankSlot): P => ({
		...point,
		...axis.make(
			axis.across(point) + columnOf(slot).across - slot.across,
			axis.along(point),
		),
	});
	const straightEdges = new Set(
		mainLineEdges.filter((edge) => {
			const [source, ...others] = slotsOf(edge).map(columnOf);
			return others.every((column) => column === source);
		}),
	);
	return {
		...placed,
		nodes: placed.nodes.map(({ id, bounds }) => ({
			id,
			bounds: moveWithSlot(bounds, nodeSlots.get(id) as RankSlot),
		})),
		containers: placed.containers.map(({ id, bounds, titleHeight }) => {
			const { start, end } = containerSlots.get(id) as ContainerSlots;
			const startAcross = Math.min(
				...start.map((slot) => columnOf(slot).across),
			);
			const endAcross = Math.max(...end.map((slot) => columnOf(slot).across));
			const { x: width, y: height } = axis.make(
				endAcross - startAcross,
				axis.alongExtent(bounds),
			);
			return {
				id,
				bounds: {
					...axis.make(startAcross, axis.alongStart(bounds)),
					width,
					height,
				},
				titleHeight: axis.acrossStartSide === "top" ? 0 : titleHeight,
			};
		}),
		edges: placed.edges.map((dagreEdge) => {
			const slots = slotsOf(dagreEdge.edge);
			return {
				...dagreEdge,
				points: dagreEdge.points.map((point, index) =>
					moveWithSlot(point, slots[index]),
				),
				...(straightEdges.has(dagreEdge.edge) ? { isOnMainLine: true } : {}),
			};
		}),
	};
};
