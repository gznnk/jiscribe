import { splitLayoutGraph } from "../splitLayoutGraph";
import type { LayeredGraph } from "../types";

/** A graph's flow, and the parts beside it that no edge gives a place in the ranks. */
export type LooseSplit = {
	/** Every part (see splitLayoutGraph) with an edge between two nodes, all as one graph. */
	flow: LayeredGraph;
	/** The loose parts, those with no such edge, whose first node is given before the flow's first. */
	before: readonly LayeredGraph[];
	/** The other loose parts. */
	after: readonly LayeredGraph[];
};

/**
 * Tells the loose parts of a graph (a title, a legend, a list) from its flow. A node with
 * no edge that shares a container with one of the flow's belongs to the flow.
 *
 * @returns The split, each list and graph in the order of `graph`; undefined when no part
 *   is loose, or every one is
 */
export const splitLooseParts = (
	graph: LayeredGraph,
): LooseSplit | undefined => {
	const parts = splitLayoutGraph({
		nodes: [...graph.nodes],
		containers: [...graph.containers],
		edges: [...graph.edges],
	});
	const isLoose = ({ edges }: LayeredGraph): boolean =>
		edges.every(({ sourceId, targetId }) => sourceId === targetId);
	const looseParts = parts.filter(isLoose);
	if (looseParts.length === 0 || looseParts.length === parts.length) {
		return undefined;
	}
	const looseIds = new Set(
		looseParts.flatMap(({ nodes, containers }) =>
			[...nodes, ...containers].map(({ id }) => id),
		),
	);
	const flowIndex = parts.findIndex((part) => !isLoose(part));
	return {
		flow: {
			nodes: graph.nodes.filter(({ id }) => !looseIds.has(id)),
			containers: graph.containers.filter(({ id }) => !looseIds.has(id)),
			edges: graph.edges.filter(({ sourceId }) => !looseIds.has(sourceId)),
		},
		before: parts.slice(0, flowIndex),
		after: parts.slice(flowIndex).filter(isLoose),
	};
};
