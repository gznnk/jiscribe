import type { Rect } from "@jiscribe/geometry";

import { calcAnchorPoint } from "../../shared/calcAnchorPoint";
import type { LayoutAxis } from "../../shared/LayoutAxis";
import { toSegmentRect } from "../../shared/toSegmentRect";
import { calcLabelBox } from "../calcLabelBox";
import type { DagreResult } from "../runDagre";
import { calcArrowheadRooms, growVisualMargins } from "../sideRooms";
import type {
	LaidOutContainer,
	LaidOutNode,
	LayeredGraph,
	LayeredLayoutResult,
	LayoutGraphEdge,
} from "../types";
import { growByVisualMargin } from "../visualMargin";

/**
 * The nodes' boxes with their visual margins and the room for the arrowheads beside them
 * (see calcArrowheadRooms; a self loop has no route to tell of its own), and the containers'.
 */
const listGrownBoxes = (
	{ nodes, edges }: LayeredGraph,
	placed: {
		nodes: readonly LaidOutNode[];
		containers: readonly LaidOutContainer[];
	},
	nodeSpacing: number,
	axis: LayoutAxis,
): Rect[] => {
	const rooms = calcArrowheadRooms(edges, nodeSpacing, axis);
	const marginById = new Map(
		growVisualMargins(nodes, rooms, axis).map(
			({ id, visualMargin }) => [id, visualMargin] as const,
		),
	);
	return [
		...placed.nodes.map(({ id, bounds }) =>
			growByVisualMargin(bounds, marginById.get(id)),
		),
		...placed.containers.map(({ bounds }) => bounds),
	];
};

/**
 * Boxes that cover about what a graph will draw, before its edges are routed: the routes
 * are dagre's, and the labels are left out.
 */
export const listPlacedBoxes = (
	graph: LayeredGraph,
	placed: DagreResult,
	nodeSpacing: number,
	axis: LayoutAxis,
): Rect[] => [
	...listGrownBoxes(graph, placed, nodeSpacing, axis),
	...placed.edges.flatMap(({ points }) =>
		points.slice(1).map((point, index) => toSegmentRect(points[index], point)),
	),
];

/** Boxes that cover all a laid-out graph draws: its nodes and containers, its routes and their labels. */
export const listDrawnBoxes = (
	graph: LayeredGraph,
	laidOut: Omit<LayeredLayoutResult, "unroutedEdgeIds">,
	nodeSpacing: number,
	axis: LayoutAxis,
): Rect[] => {
	const boundsById = new Map(
		laidOut.nodes.map(({ id, bounds }) => [id, bounds] as const),
	);
	const edgeById = new Map(graph.edges.map((edge) => [edge.id, edge] as const));
	return [
		...listGrownBoxes(graph, laidOut, nodeSpacing, axis),
		...laidOut.edges.flatMap(
			({ id, source, target, points, labelPosition, labelOffset = 0 }) => {
				const { sourceId, targetId, label } = edgeById.get(
					id,
				) as LayoutGraphEdge;
				const path = [
					calcAnchorPoint(boundsById.get(sourceId) as Rect, source),
					...points,
					calcAnchorPoint(boundsById.get(targetId) as Rect, target),
				];
				const segments = path
					.slice(1)
					.map((point, index) => toSegmentRect(path[index], point));
				return label === undefined || labelPosition === undefined
					? segments
					: [
							...segments,
							calcLabelBox(
								path,
								{ position: labelPosition, offset: labelOffset },
								label,
							),
						];
			},
		),
	];
};
