import { hasTiedEnd } from "../../shared/edgeEnds";
import type { LayoutGraphEdge } from "../types";

/** What a box that only leads back into a loop adds to a way's length; any other adds 1. */
const LOOPING_NODE_LENGTH = 0.5;

/**
 * A box as the main lines are looked for, joined to the boxes a line can go on to from
 * it. An edge a line can follow leads ahead, to a later rank, and may meet its boxes at
 * their middle: neither end is kept or tied elsewhere (see LayoutGraphEdge.hasKeptEnd
 * and sourceTie). A way is a run of boxes along such edges.
 */
export type FlowNode = {
	rank: number;
	/** The boxes one edge ahead, each once, in the edges' order. */
	ahead: FlowNode[];
	/** The boxes one edge behind, likewise. */
	behind: FlowNode[];
	/** The first edge to each box ahead. */
	edgeTo: Map<FlowNode, LayoutGraphEdge>;
	/** How many edges end on the box, those no line can follow included. */
	edgeCount: number;
	/** What the box adds to the length of a way through it. */
	length: number;
};

/**
 * The boxes of a graph joined by the edges a main line can follow.
 *
 * @param nodeIds - The boxes; the result keeps their order
 * @param edges - The edges between them, in the order their boxes ahead and behind are
 *   listed in
 * @param rankById - Every box's rank, growing from an edge's source to its target
 *   except for an edge that closes a loop
 */
export const createFlowNodes = (
	nodeIds: readonly string[],
	edges: readonly LayoutGraphEdge[],
	rankById: ReadonlyMap<string, number>,
): FlowNode[] => {
	const nodeById = new Map(
		nodeIds.map((id): [string, FlowNode] => [
			id,
			{
				rank: rankById.get(id) as number,
				ahead: [],
				behind: [],
				edgeTo: new Map(),
				edgeCount: 0,
				length: 1,
			},
		]),
	);
	const targetsByNode = new Map<FlowNode, FlowNode[]>(
		[...nodeById.values()].map((node) => [node, []]),
	);
	for (const edge of edges) {
		const source = nodeById.get(edge.sourceId) as FlowNode;
		const target = nodeById.get(edge.targetId) as FlowNode;
		source.edgeCount += 1;
		target.edgeCount += 1;
		targetsByNode.get(source)?.push(target);
		if (
			target.rank > source.rank &&
			edge.hasKeptEnd !== true &&
			!hasTiedEnd(edge) &&
			!source.edgeTo.has(target)
		) {
			source.edgeTo.set(target, edge);
			source.ahead.push(target);
			target.behind.push(source);
		}
	}
	const nodes = [...nodeById.values()];
	// Last rank first, so the box an edge leads back to is not among these yet.
	const nodesReachingAnEnd = new Set<FlowNode>();
	for (const node of [...nodes].sort((a, b) => b.rank - a.rank)) {
		const targets = targetsByNode.get(node) as FlowNode[];
		if (
			targets.length === 0 ||
			targets.some((target) => nodesReachingAnEnd.has(target))
		) {
			nodesReachingAnEnd.add(node);
		} else {
			node.length = LOOPING_NODE_LENGTH;
		}
	}
	return nodes;
};

/** The boxes one step from a box, along the edges or against them. */
export type ListSteps = (node: FlowNode) => readonly FlowNode[];

/** The box and every box a way along the steps leads to from it. */
const collectReached = (
	start: FlowNode,
	listSteps: ListSteps,
): ReadonlySet<FlowNode> => {
	const reached = new Set([start]);
	// Walking a set also yields what is added to it on the way.
	for (const node of reached) {
		for (const next of listSteps(node)) {
			reached.add(next);
		}
	}
	return reached;
};

/**
 * The length of the longest way from each box along the steps, the box itself
 * included.
 *
 * @param nodes - The boxes, each after every one a step leads to from it
 * @param lengthsBeyond - The lengths from boxes not among them, for a step that leads to
 *   one; a step to a box in neither ends the way
 */
export const calcWayLengths = (
	nodes: readonly FlowNode[],
	listSteps: ListSteps,
	lengthsBeyond?: ReadonlyMap<FlowNode, number>,
): ReadonlyMap<FlowNode, number> => {
	const lengthByNode = new Map<FlowNode, number>();
	for (const node of nodes) {
		const longestAfter = listSteps(node).reduce(
			(longest, next) =>
				Math.max(
					longest,
					lengthByNode.get(next) ?? lengthsBeyond?.get(next) ?? 0,
				),
			0,
		);
		lengthByNode.set(node, node.length + longestAfter);
	}
	return lengthByNode;
};

/** The length of the longest way from one box along the steps, the box itself included. */
export const calcWayLength = (
	start: FlowNode,
	listSteps: ListSteps,
): number => {
	const farthestFirst = [...collectReached(start, listSteps)].sort(
		(a, b) => Math.abs(b.rank - start.rank) - Math.abs(a.rank - start.rank),
	);
	return calcWayLengths(farthestFirst, listSteps).get(start) as number;
};

/** By box, the ways that lead to it, each by the first box on it. */
export type WaysByNode = ReadonlyMap<FlowNode, ReadonlySet<FlowNode>>;

const isSameWays = (
	ways: ReadonlySet<FlowNode>,
	otherWays: ReadonlySet<FlowNode>,
): boolean =>
	ways.size === otherWays.size && [...ways].every((way) => otherWays.has(way));

/**
 * Walks several ways ahead together, rank by rank, up to where every box still to come
 * stands on one rank and the same of them lead to each: nothing further ahead tells
 * those apart, nor does any other way get there.
 *
 * @param firsts - The first box on each way
 * @returns The ways to each box walked, `firsts` included, and to each one still to come
 *   where the walk ended; the ways that lead to those lead to all that is past them
 */
export const walkWaysAhead = (firsts: readonly FlowNode[]): WaysByNode => {
	const waysByNode = new Map(
		firsts.map((first): [FlowNode, Set<FlowNode>] => [first, new Set([first])]),
	);
	const waysTo = (node: FlowNode): Set<FlowNode> =>
		waysByNode.get(node) as Set<FlowNode>;
	let toCome = [...firsts];
	const isUndecided = (): boolean =>
		toCome.some(
			(node) =>
				node.rank !== toCome[0].rank ||
				!isSameWays(waysTo(node), waysTo(toCome[0])),
		);
	while (isUndecided()) {
		const rank = Math.min(...toCome.map((node) => node.rank));
		const row = toCome.filter((node) => node.rank === rank);
		toCome = toCome.filter((node) => node.rank !== rank);
		for (const node of row) {
			for (const next of node.ahead) {
				if (!waysByNode.has(next)) {
					waysByNode.set(next, new Set());
					toCome.push(next);
				}
				for (const way of waysTo(node)) {
					waysTo(next).add(way);
				}
			}
		}
	}
	return waysByNode;
};
