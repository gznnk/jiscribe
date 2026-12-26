import {
	type BoundingBox,
	type Point,
	type Rect,
	convertBoundingBoxToRect,
	convertRectToBoundingBox,
	unionBoundingBoxes,
} from "@jiscribe/geometry";

import { calcMovesBeside } from "./calcMovesBeside";
import type { LayoutAxis } from "../../shared/LayoutAxis";
import { isReversedFlow } from "../../shared/LayoutDirection";
import type {
	LaidOutContainer,
	LaidOutNode,
	LayeredLayoutOptions,
} from "../types";

/** The boxes of a graph where they stand. */
type PlacedBoxes = {
	nodes: readonly LaidOutNode[];
	containers: readonly LaidOutContainer[];
};

/** A graph laid out on its own. */
export type PlacedGraph = PlacedBoxes & {
	/** Boxes that cover all it draws, those of its nodes and containers included. */
	drawnBoxes: readonly Rect[];
};

/** The box around some rects, one at least. */
const unionRects = (rects: readonly Rect[]): Rect =>
	convertBoundingBoxToRect(
		unionBoundingBoxes(rects.map(convertRectToBoundingBox)) as BoundingBox,
	);

/** The box around the boxes and containers, what the layout's own origin is the top-left of. */
export const calcPlacedBounds = ({ nodes, containers }: PlacedBoxes): Rect =>
	unionRects([...nodes, ...containers].map(({ bounds }) => bounds));

const moveBoxes = (
	{ nodes, containers }: PlacedBoxes,
	{ x, y }: Point,
): PlacedBoxes => {
	const move = <B extends { bounds: Rect }>(box: B): B => ({
		...box,
		bounds: { ...box.bounds, x: box.bounds.x + x, y: box.bounds.y + y },
	});
	return { nodes: nodes.map(move), containers: containers.map(move) };
};

/**
 * Sets the loose parts in a row on either side of the flow (see calcMovesBeside), and
 * moves the whole so that the top-left of its boxes and containers is (0, 0).
 *
 * @param before - The parts of the row before the flow across the ranks, in their order there
 * @param after - The parts of the row after it, likewise
 * @returns The boxes of them all, and how far the flow was moved
 */
export const setLoosePartsBeside = (
	flow: PlacedGraph,
	before: readonly PlacedGraph[],
	after: readonly PlacedGraph[],
	options: Required<LayeredLayoutOptions>,
	axis: LayoutAxis,
): PlacedBoxes & { flowMove: Point } => {
	const flowArea = {
		bounds: calcPlacedBounds(flow),
		drawnBoxes: flow.drawnBoxes,
	};
	const setInRow = (
		parts: readonly PlacedGraph[],
		side: "before" | "after",
	): PlacedBoxes[] => {
		const moves = calcMovesBeside(
			parts.map((part) => ({
				bounds: calcPlacedBounds(part),
				drawnBounds: unionRects(part.drawnBoxes),
			})),
			side,
			flowArea,
			options,
			axis,
			isReversedFlow(options.direction),
		);
		return parts.map((part, index) => moveBoxes(part, moves[index]));
	};
	const graphs = [
		flow,
		...setInRow(before, "before"),
		...setInRow(after, "after"),
	];
	const all: PlacedBoxes = {
		nodes: graphs.flatMap(({ nodes }) => nodes),
		containers: graphs.flatMap(({ containers }) => containers),
	};
	const { x, y } = calcPlacedBounds(all);
	const flowMove = { x: 0 - x, y: 0 - y };
	return { ...moveBoxes(all, flowMove), flowMove };
};
