import {
	type FlowNode,
	type ListSteps,
	calcWayLength,
	calcWayLengths,
	collectReached,
	createFlowNodes,
} from "./FlowNode";
import type { LayoutGraphEdge } from "../types";

/**
 * Fewest boxes on a main line: an edge puts its own two boxes on one column by its ends
 * alone, where they can meet it (see chooseEdgeAnchors).
 */
const MIN_LINE_NODES = 3;

/**
 * From how many ways about as long as each other the box they leave or reach is a hub:
 * none of them is the main one then, so a line ends at a box they leave and starts
 * anew at a box they reach.
 */
const MIN_HUB_WAYS = 3;

/** The share of the longest way's length from which a way counts as about as long. */
const ALIKE_LENGTH_SHARE = 0.5;

const stepAhead: ListSteps = ({ ahead }) => ahead;
const stepBehind: ListSteps = ({ behind }) => behind;

/** Whether a way counts as about as long as another one. */
const isAlike = (length: number, longest: number): boolean =>
	length >= longest * ALIKE_LENGTH_SHARE;

/** A way out of a box, by the first box on it, with every box it leads to. */
type Branch = { first: FlowNode; reached: ReadonlySet<FlowNode> };

/** How many of the branches lead to each box. */
const countReaching = (
	branches: readonly Branch[],
): ReadonlyMap<FlowNode, number> => {
	const counts = new Map<FlowNode, number>();
	for (const { reached } of branches) {
		for (const node of reached) {
			counts.set(node, (counts.get(node) ?? 0) + 1);
		}
	}
	return counts;
};

/**
 * The ways out of a box about as long as the longest, one per box ahead that none of the
 * others leads to. Each is measured on the boxes it alone leads to: from where two meet
 * on, they are as long as each other whichever is taken.
 */
const listBranches = ({ ahead }: FlowNode): Branch[] => {
	const ways = ahead.map((first) => ({
		first,
		reached: collectReached(first, stepAhead),
	}));
	const reachingCounts = countReaching(ways);
	const branches = ways.filter(({ first }) => reachingCounts.get(first) === 1);
	const branchCounts = countReaching(branches);
	const lengths = branches.map(({ first }) =>
		calcWayLength(first, ({ ahead: next }) =>
			next.filter((node) => branchCounts.get(node) === 1),
		),
	);
	const longest = lengths.reduce((a, b) => Math.max(a, b), 0);
	return branches.filter((_, index) => isAlike(lengths[index], longest));
};

/** The one box where all the branches meet first; undefined when there is none, or several. */
const findMeeting = (branches: readonly Branch[]): FlowNode | undefined => {
	const reachedByAll = new Set(
		[...countReaching(branches)]
			.filter(([, count]) => count === branches.length)
			.map(([node]) => node),
	);
	const meetings = [...reachedByAll].filter(
		({ behind }) => !behind.some((previous) => reachedByAll.has(previous)),
	);
	return meetings.length === 1 ? meetings[0] : undefined;
};

/**
 * Whether `node` is a hub where a line arrives as one of several ways about as long as
 * its own.
 *
 * @param lengthSoFar - The length of the longest way back from the line's last box
 * @param lineNodes - The boxes of every line up to there; the other ways are measured
 *   back from `node` without them
 */
const isGathering = (
	node: FlowNode,
	lengthSoFar: number,
	lineNodes: ReadonlySet<FlowNode>,
): boolean => {
	const listOthersBehind: ListSteps = ({ behind }) =>
		behind.filter((previous) => !lineNodes.has(previous));
	const others = listOthersBehind(node);
	// The line itself is one of the ways.
	if (others.length + 1 < MIN_HUB_WAYS) {
		return false;
	}
	const alikeOthers = others.filter((other) =>
		isAlike(calcWayLength(other, listOthersBehind), lengthSoFar),
	);
	return alikeOthers.length + 1 >= MIN_HUB_WAYS;
};

/**
 * Where a line goes on from a box that is no hub: to the box with the longest way
 * ahead, the first of several. Undefined when nothing leads ahead, and when no other of
 * those ever meets the first again: either could be the main one, and going on with one
 * would pull the box off the middle of the two.
 */
const pickNext = (
	{ ahead }: FlowNode,
	lengthsAhead: ReadonlyMap<FlowNode, number>,
): FlowNode | undefined => {
	const lengthOf = (node: FlowNode): number => lengthsAhead.get(node) as number;
	const longest = ahead.reduce((a, node) => Math.max(a, lengthOf(node)), 0);
	const [first, ...rivals] = ahead.filter((node) => lengthOf(node) === longest);
	if (rivals.length === 0) {
		return first;
	}
	const reachedFromFirst = collectReached(first, stepAhead);
	return rivals.some((rival) =>
		[...collectReached(rival, stepAhead)].some((node) =>
			reachedFromFirst.has(node),
		),
	)
		? first
		: undefined;
};

/** The runs of boxes a line takes through one connected part, from its start to its end. */
const traceLines = (nodes: readonly FlowNode[]): FlowNode[][] => {
	const firstRankFirst = [...nodes].sort((a, b) => a.rank - b.rank);
	const lengthsAhead = calcWayLengths([...firstRankFirst].reverse(), stepAhead);
	const lengthsBehind = calcWayLengths(firstRankFirst, stepBehind);
	const start = nodes.reduce((longest, node) =>
		(lengthsAhead.get(node) as number) > (lengthsAhead.get(longest) as number)
			? node
			: longest,
	);
	const lines = [[start]];
	const lineNodes = new Set([start]);
	for (;;) {
		const line = lines[lines.length - 1];
		const last = line[line.length - 1];
		const branches = last.ahead.length < MIN_HUB_WAYS ? [] : listBranches(last);
		const isSplitting = branches.length >= MIN_HUB_WAYS;
		const next = isSplitting
			? findMeeting(branches)
			: pickNext(last, lengthsAhead);
		if (next === undefined) {
			return lines;
		}
		if (
			isSplitting ||
			isGathering(next, lengthsBehind.get(last) as number, lineNodes)
		) {
			lines.push([next]);
		} else {
			line.push(next);
		}
		lineNodes.add(next);
	}
};

/**
 * The line without the boxes that are a mere detour of it: nothing but the line runs
 * through such a box, and an edge already joins the box before it to the one after.
 */
const dropDetours = (line: readonly FlowNode[]): FlowNode[] =>
	line.filter(
		(node, index) =>
			index === 0 ||
			index === line.length - 1 ||
			node.edgeCount !== 2 ||
			!line[index - 1].edgeTo.has(line[index + 1]),
	);

/**
 * The main lines of one connected part of a graph: the runs of boxes its flow mostly
 * goes along, which straightenMainLines puts on one column each.
 *
 * A line starts at the box with the longest way ahead and always goes on into the
 * longest. It ends where nothing leads ahead, and where two ways ahead are as long and
 * never meet again (the two halves of an organisation chart). At a hub (see
 * MIN_HUB_WAYS) it is cut: past a box many ways leave, the next one starts where they
 * all meet again, and at a box many ways reach, from that box. A box that only leads
 * back into a loop counts half in a way's length.
 *
 * @param nodeIds - The part's boxes, at least one; the first of several with an equal
 *   claim starts the line
 * @param edges - The part's edges, each between two different boxes of it; the first of
 *   several with an equal claim is followed
 * @param rankById - Every box's rank (see DagreResult.ranks)
 * @returns Each line as the edges it runs along, from its first box to its last; no
 *   two lines share a box, and each has at least MIN_LINE_NODES
 */
export const findMainLines = (
	nodeIds: readonly string[],
	edges: readonly LayoutGraphEdge[],
	rankById: ReadonlyMap<string, number>,
): LayoutGraphEdge[][] => {
	if (nodeIds.length < MIN_LINE_NODES) {
		return [];
	}
	return traceLines(createFlowNodes(nodeIds, edges, rankById))
		.map(dropDetours)
		.filter((line) => line.length >= MIN_LINE_NODES)
		.map((line) =>
			line
				.slice(1)
				.map((node, index) => line[index].edgeTo.get(node) as LayoutGraphEdge),
		);
};
