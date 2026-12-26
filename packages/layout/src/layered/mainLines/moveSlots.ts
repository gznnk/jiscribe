import type { Point } from "@jiscribe/geometry";

import type { ContainerSlots, RankSlot, RankSlots } from "./listRankSlots";
import type { LayoutAxis } from "../../shared/LayoutAxis";
import type { DagreResult } from "../runDagre";

/**
 * Dagre's result with every slot moved across the ranks: the boxes, the containers' sides
 * and the points of the routes. In a sideways flow the slots hold the containers' title
 * bands (see listRankSlots), so the containers have room for them from then on.
 *
 * @param placed - The result `slots` were listed from
 * @param acrossOf - Where a slot is to stand, in px, in the terms of {@link RankSlot.across}
 */
export const moveSlots = (
	placed: DagreResult,
	{ nodeSlots, routeSlots, containerSlots }: RankSlots,
	acrossOf: (slot: RankSlot) => number,
	axis: LayoutAxis,
): DagreResult => {
	const moveWithSlot = <P extends Point>(point: P, slot: RankSlot): P => ({
		...point,
		...axis.make(
			axis.across(point) + acrossOf(slot) - slot.across,
			axis.along(point),
		),
	});
	return {
		...placed,
		nodes: placed.nodes.map(({ id, bounds }) => ({
			id,
			bounds: moveWithSlot(bounds, nodeSlots.get(id) as RankSlot),
		})),
		containers: placed.containers.map(({ id, bounds, titleHeight }) => {
			const { start, end } = containerSlots.get(id) as ContainerSlots;
			const startAcross = Math.min(...start.map(acrossOf));
			const endAcross = Math.max(...end.map(acrossOf));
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
				titleHeight,
				hasTitleRoom: axis.acrossStartSide === "top",
			};
		}),
		edges: placed.edges.map((dagreEdge) => {
			const slots = routeSlots.get(dagreEdge.edge) as readonly RankSlot[];
			return {
				...dagreEdge,
				points: dagreEdge.points.map((point, index) =>
					moveWithSlot(point, slots[index]),
				),
			};
		}),
	};
};
