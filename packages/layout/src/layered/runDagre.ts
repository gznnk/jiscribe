import { Graph, layout } from "@dagrejs/dagre";
import type { Point } from "@jiscribe/geometry";

import type {
	LaidOutContainer,
	LaidOutNode,
	LayeredLayoutOptions,
	LayoutGraphContainer,
	LayoutGraphEdge,
	LayoutGraphNode,
} from "./types";
import { readVisualMargin, requireVisualMargin } from "./visualMargin";
import { EDGE_SLOT_SPACING } from "../shared/edgeSpacing";
import { type LayoutAxis, createLayoutAxis } from "../shared/LayoutAxis";

/** What dagre routed for one edge, in the coordinates of its result. */
export type DagreEdge = {
	edge: LayoutGraphEdge;
	/**
	 * The polyline dagre routed, border to border, from the source to the target. Between
	 * its two ends it has one point on every rank between the two boxes' ranks.
	 */
	points: Point[];
	/** Which of `points` dagre centred the label on, for an edge given one with a size. */
	labelIndex?: number;
	/**
	 * True for an edge straightenMainLines drew a main line along: the centres of its two
	 * boxes and every point between them stand on one line.
	 */
	isOnMainLine?: boolean;
};

/** A container and the band its title takes. */
export type DagreContainer = LaidOutContainer & {
	/**
	 * Height in px of the title band, below the container's top edge; 0 for a container
	 * without one.
	 */
	titleHeight: number;
	/** Whether `bounds` has room for the band already; where not, reserveTitleBands makes it. */
	hasTitleRoom: boolean;
};

/** What stands at one place of a rank. */
export type DagreRankItem =
	/** A box. */
	| { kind: "node"; id: string }
	/** A route passing the rank, by the point `points[pointIndex]` of its {@link DagreEdge}. */
	| { kind: "route"; edge: LayoutGraphEdge; pointIndex: number }
	/** The side of a container toward the rank's start: what follows it stands inside. */
	| { kind: "containerStart"; id: string }
	/** The side of a container toward the rank's end: what follows it stands outside again. */
	| { kind: "containerEnd"; id: string };

export type DagreResult = {
	nodes: LaidOutNode[];
	containers: DagreContainer[];
	/** Every edge given except the self loops, which dagre does not route. */
	edges: DagreEdge[];
	/**
	 * What dagre has on each rank, in its order across the ranks. The ranks go from an
	 * edge's source to its target, except where the edge closes a loop; the boxes of one
	 * are centred on one coordinate along the flow until alignTiedTops lines them up on their
	 * top edges. A rank may be empty.
	 */
	ranks: readonly (readonly DagreRankItem[])[];
};

/**
 * The size dagre places a node by: its box grown by its visual margin, along the rank
 * axis by the larger of the two margins there on both sides, so that dagre's centre is
 * the box's centre on that axis and a rank's boxes stay lined up on their centres
 * (every stage up to alignTiedTops tells rows apart by them, see RowIndex). At least 1px
 * each way, since dagre cannot clip an edge to a box with no extent and throws.
 */
export const calcDagreNodeSize = (
	node: LayoutGraphNode,
	axis: LayoutAxis,
): { width: number; height: number } => {
	const margin = node.visualMargin;
	const along =
		axis.alongSize(node) +
		2 *
			Math.max(
				readVisualMargin(margin, axis.behindSide),
				readVisualMargin(margin, axis.aheadSide),
			);
	const across =
		axis.acrossSize(node) +
		readVisualMargin(margin, axis.acrossStartSide) +
		readVisualMargin(margin, axis.acrossEndSide);
	const { x: width, y: height } = axis.make(across, along);
	return { width: Math.max(width, 1), height: Math.max(height, 1) };
};

/** What {@link readRanks} reads of the labels on dagre's own working graph. */
type DagreWorkingLabel = {
	rank: number;
	order: number;
	/** On a container: the names of the nodes that mark its two sides, by rank. */
	borderLeft?: string[];
	borderRight?: string[];
	/** On a node that stands for a route passing a rank: the edge as dagre has it. */
	edgeObj?: { name: string };
	edgeLabel?: { forwardName?: string };
	/** What a node dagre added stands for; absent on a box and a container. */
	dummy?: string;
};

/**
 * What stands on each rank (see DagreResult.ranks), read off dagre's working graph once
 * it has ordered the ranks: its result says neither where on a rank a container's sides
 * are nor which routes run inside it.
 *
 * @param edgeById - The edges dagre was given
 */
const readRanks = (
	workingGraph: Graph,
	edgeById: ReadonlyMap<string, LayoutGraphEdge>,
): DagreRankItem[][] => {
	const labelOf = (name: string): DagreWorkingLabel =>
		workingGraph.node(name) as DagreWorkingLabel;
	const placesByRank: { order: number; item: DagreRankItem }[][] = [];
	const place = (name: string, item: DagreRankItem): void => {
		const { rank, order } = labelOf(name);
		(placesByRank[rank] ??= []).push({ order, item });
	};
	for (const name of workingGraph.nodes()) {
		const label = labelOf(name);
		if (label.borderLeft !== undefined && label.borderRight !== undefined) {
			for (const borderName of Object.values(label.borderLeft)) {
				place(borderName, { kind: "containerStart", id: name });
			}
			for (const borderName of Object.values(label.borderRight)) {
				place(borderName, { kind: "containerEnd", id: name });
			}
		} else if (label.edgeObj !== undefined) {
			// Dagre turns an edge that closes a loop round and renames it.
			const edge = edgeById.get(
				label.edgeLabel?.forwardName ?? label.edgeObj.name,
			) as LayoutGraphEdge;
			place(name, {
				kind: "route",
				edge,
				pointIndex: Math.abs(label.rank - labelOf(edge.sourceId).rank),
			});
		} else if (label.dummy === undefined) {
			place(name, { kind: "node", id: name });
		}
	}
	return Array.from(placesByRank, (places = []) =>
		places.sort((a, b) => a.order - b.order).map(({ item }) => item),
	);
};

/**
 * Run dagre's layered layout over the graph, checking the input first, and hand the
 * result back in dagre's own coordinates (see pinToOrigin).
 *
 * @param nodes - The boxes to place; ids must be distinct. A node's visual margin is
 *   placed as part of it (see calcDagreNodeSize), the box set at the margin's distance
 *   from where dagre's box starts across the rank axis
 * @param edges - Directed edges between the nodes; one naming an unknown node or a
 *   container is an error, a self loop is left out
 * @param options - Direction and gaps, every field present
 * @param containers - Containers the nodes may sit inside; each must hold a node or a
 *   container, since dagre sizes it from what it holds
 */
export const runDagre = (
	nodes: readonly LayoutGraphNode[],
	edges: readonly LayoutGraphEdge[],
	options: Required<LayeredLayoutOptions>,
	containers: readonly LayoutGraphContainer[],
): DagreResult => {
	const graph = new Graph({ multigraph: true, compound: true });
	graph.setGraph({
		rankdir: options.direction,
		nodesep: options.nodeSpacing,
		ranksep: options.rankSpacing,
		edgesep: EDGE_SLOT_SPACING,
		marginx: 0,
		marginy: 0,
	});
	graph.setDefaultEdgeLabel(() => ({}));
	const axis = createLayoutAxis(options.direction);
	const containerIds = new Set<string>();
	for (const container of containers) {
		if (containerIds.has(container.id)) {
			throw new Error(`duplicate container id: ${container.id}`);
		}
		containerIds.add(container.id);
		graph.setNode(container.id, {});
	}
	const requireContainer = (ownerId: string, parentId: string): void => {
		if (!containerIds.has(parentId)) {
			throw new Error(`${ownerId} names an unknown container: ${parentId}`);
		}
	};
	for (const container of containers) {
		if (container.parentId !== undefined) {
			requireContainer(container.id, container.parentId);
			graph.setParent(container.id, container.parentId);
		}
	}
	const nodeIds = new Set<string>();
	for (const node of nodes) {
		if (nodeIds.has(node.id) || containerIds.has(node.id)) {
			throw new Error(`duplicate node id: ${node.id}`);
		}
		requireVisualMargin(node);
		nodeIds.add(node.id);
		graph.setNode(node.id, calcDagreNodeSize(node, axis));
		if (node.parentId !== undefined) {
			requireContainer(node.id, node.parentId);
			graph.setParent(node.id, node.parentId);
		}
	}
	// dagre sizes a container from what it holds, so an empty one has no size to give.
	for (const container of containers) {
		if (graph.children(container.id).length === 0) {
			throw new Error(`container ${container.id} holds nothing`);
		}
	}
	const routedEdges: LayoutGraphEdge[] = [];
	for (const edge of edges) {
		for (const endId of [edge.sourceId, edge.targetId]) {
			if (containerIds.has(endId)) {
				throw new Error(`edge ${edge.id} ends on a container: ${endId}`);
			}
			if (!nodeIds.has(endId)) {
				throw new Error(`edge ${edge.id} names an unknown node: ${endId}`);
			}
		}
		if (edge.sourceId === edge.targetId) {
			continue;
		}
		graph.setEdge(
			edge.sourceId,
			edge.targetId,
			edge.label === undefined
				? {}
				: { width: edge.label.width, height: edge.label.height, labelpos: "c" },
			edge.id,
		);
		routedEdges.push(edge);
	}

	let ranks: DagreRankItem[][] = [];
	layout(graph, {
		customOrder: (workingGraph, order) => {
			order(workingGraph, {});
			ranks = readRanks(
				workingGraph,
				new Map(routedEdges.map((edge) => [edge.id, edge] as const)),
			);
		},
	});

	// Dagre hands back centres.
	const placedNodes = nodes.map((node) => {
		const placed = graph.node(node.id) as {
			x: number;
			y: number;
			width: number;
			height: number;
		};
		const topLeft = axis.make(
			axis.across(placed) -
				axis.acrossSize(placed) / 2 +
				readVisualMargin(node.visualMargin, axis.acrossStartSide),
			axis.along(placed) - axis.alongSize(node) / 2,
		);
		return {
			id: node.id,
			bounds: { ...topLeft, width: node.width, height: node.height },
		};
	});
	const placedContainers = containers.map((container) => {
		const placed = graph.node(container.id) as {
			x: number;
			y: number;
			width: number;
			height: number;
		};
		return {
			id: container.id,
			bounds: {
				x: placed.x - placed.width / 2,
				y: placed.y - placed.height / 2,
				width: placed.width,
				height: placed.height,
			},
			titleHeight: container.titleHeight ?? 0,
			hasTitleRoom: false,
		};
	});
	const placedEdges = routedEdges.map((edge): DagreEdge => {
		const routed = graph.edge(edge.sourceId, edge.targetId, edge.id) as {
			points?: Point[];
			x?: number;
			y?: number;
		};
		const points = (routed.points ?? []).map(({ x, y }) => ({ x, y }));
		const labelIndex = points.findIndex(
			({ x, y }) => x === routed.x && y === routed.y,
		);
		return { edge, points, ...(labelIndex >= 0 ? { labelIndex } : {}) };
	});
	return {
		nodes: placedNodes,
		containers: placedContainers,
		edges: placedEdges,
		ranks,
	};
};
