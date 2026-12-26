import type { LooseSplit } from "./splitLooseParts";
import type { LayoutAxis } from "../../shared/LayoutAxis";
import {
	type DagreRankItem,
	type DagreResult,
	calcDagreNodeSize,
} from "../runDagre";
import type { LayeredGraph } from "../types";

/**
 * How much longer than the flow's boxes on its rank a loose box has to be to count, as a
 * share of the rank spacing: less goes unnoticed, and is not worth placing the flow again.
 */
const LEAST_STRETCH_RATIO = 0.5;

/**
 * Whether the loose parts may have made the ranks take noticeably more room than the flow
 * alone needs: a box of theirs is longer along the flow than the flow's own boxes on its
 * rank (see LEAST_STRETCH_RATIO), or they hold a container, whose padding takes room
 * between the ranks however long it is.
 *
 * @param ranks - What dagre has on each rank, for the whole graph
 */
export const canLoosePartsStretchRanks = (
	ranks: DagreResult["ranks"],
	{ flow, before, after }: LooseSplit,
	rankSpacing: number,
	axis: LayoutAxis,
): boolean => {
	const looseParts = [...before, ...after];
	if (looseParts.some(({ containers }) => containers.length > 0)) {
		return true;
	}
	const readExtents = (
		graphs: readonly LayeredGraph[],
	): ReadonlyMap<string, number> =>
		new Map(
			graphs.flatMap(({ nodes }) =>
				nodes.map(
					(node) =>
						[node.id, axis.alongSize(calcDagreNodeSize(node, axis))] as const,
				),
			),
		);
	const flowExtents = readExtents([flow]);
	const looseExtents = readExtents(looseParts);
	const calcLongest = (
		items: readonly DagreRankItem[],
		extents: ReadonlyMap<string, number>,
	): number =>
		items.reduce(
			(longest, item) =>
				item.kind === "node"
					? Math.max(longest, extents.get(item.id) ?? 0)
					: longest,
			0,
		);
	return ranks.some(
		(items) =>
			calcLongest(items, looseExtents) - calcLongest(items, flowExtents) >
			rankSpacing * LEAST_STRETCH_RATIO,
	);
};
