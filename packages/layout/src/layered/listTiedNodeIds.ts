import type { LayoutGraphEdge } from "./types";

/** The ids of the nodes an end of one of the edges is tied to a place of. */
export const listTiedNodeIds = (
	edges: readonly LayoutGraphEdge[],
): ReadonlySet<string> =>
	new Set(
		edges.flatMap(({ sourceId, targetId, sourceTie, targetTie }) => [
			...(sourceTie === undefined ? [] : [sourceId]),
			...(targetTie === undefined ? [] : [targetId]),
		]),
	);
