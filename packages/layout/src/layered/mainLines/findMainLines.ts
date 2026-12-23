import {
	type FlowNode,
	type ListSteps,
	type WaysByNode,
	calcWayLength,
	calcWayLengths,
	createFlowNodes,
	walkWaysAhead,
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

/**
 * The ways out of a box about as long as the longest, each by its first box, one per box
 * ahead that none of the others leads to. Each is measured on the boxes it alone leads
 * to: from where two meet on, they are as long as each other whichever is taken.
 *
 * @param waysByNode - What walkWaysAhead gives for the boxes ahead
 */
const listBranches = (
	{ ahead }: FlowNode,
	waysByNode: WaysByNode,
	lengthsAhead: ReadonlyMap<FlowNode, number>,
): FlowNode[] => {
	const branches = new Set(
		ahead.filter((first) => waysByNode.get(first)?.size === 1),
	);
	const isOnOneAlone = (node: FlowNode): boolean =>
		[...(waysByNode.get(node) as ReadonlySet<FlowNode>)].filter((way) =>
			branches.has(way),
		).length === 1;
	const lengths = calcWayLengths(
		[...waysByNode.keys()].filter(isOnOneAlone).sort((a, b) => b.rank - a.rank),
		// Past where the walk ended, a box is led to by what leads to the one before it.
		({ ahead: next }) =>
			next.filter((node) => !waysByNode.has(node) || isOnOneAlone(node)),
		lengthsAhead,
	);
	const lengthOf = (first: FlowNode): number => lengths.get(first) as number;
	const longest = [...branches].reduce(
		(a, first) => Math.max(a, lengthOf(first)),
		0,
	);
	return [...branches].filter((first) => isAlike(lengthOf(first), longest));
};

/** The one box where all the branches meet first; undefined when there is none, or several. */
const findMeeting = (
	branches: readonly FlowNode[],
	waysByNode: WaysByNode,
): FlowNode | undefined => {
	const reachedByAll = new Set(
		[...waysByNode]
			.filter(([, ways]) => branches.every((first) => ways.has(first)))
			.map(([node]) => node),
	);
	const meetings = [...reachedByAll].filter(
		({ behind }) => !behind.some((previous) => reachedByAll.has(previous)),
	);
	return meetings.length === 1 ? meetings[0] : undefined;
};

/**
 * What a box does to a line that reaches it when it is a hub many ways leave: the line
 * ends there, and the next one starts at `meeting`, undefined when the ways do not all
 * meet at one box. Undefined for a box that is no such hub.
 */
const findSplit = (
	node: FlowNode,
	lengthsAhead: ReadonlyMap<FlowNode, number>,
): { meeting: FlowNode | undefined } | undefined => {
	if (node.ahead.length < MIN_HUB_WAYS) {
		return undefined;
	}
	const waysByNode = walkWaysAhead(node.ahead);
	const branches = listBranches(node, waysByNode, lengthsAhead);
	return branches.length < MIN_HUB_WAYS
		? undefined
		: { meeting: findMeeting(branches, waysByNode) };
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
	const isMet = [...walkWaysAhead([first, ...rivals]).values()].some(
		(ways) => ways.size > 1 && ways.has(first),
	);
	return isMet ? first : undefined;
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
		const split = findSplit(last, lengthsAhead);
		const next =
			split === undefined ? pickNext(last, lengthsAhead) : split.meeting;
		if (next === undefined) {
			return lines;
		}
		if (
			split !== undefined ||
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
