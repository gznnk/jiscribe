import type { Point, Rect } from "@jiscribe/geometry";

import type { FlowFrame } from "./readFlowFrame";
import { FLOW_EMPTY_CONTENT_HEIGHT } from "../../model/objects/primitives/FlowDoc";

/** Where {@link calcFlowLayout} puts a flow's children, and how tall that makes it. */
export type FlowLayout = {
	/**
	 * The top-left each child's box is to be moved to, positionally matching the
	 * boxes given; null for a child given no box, which is left where it is.
	 */
	childPositions: (Point | null)[];
	/** The flow's height, padding included. */
	height: number;
};

/**
 * Stacks a flow's children top to bottom in the order given, each top edge `gap`
 * below the box before it and its left edge at the inner left edge, inside the
 * padding. The one rule a flow is laid out by, on the canvas and in the document
 * layer alike.
 *
 * @param flow - The flow's own frame and spacing (readFlowFrame)
 * @param childBoxes - Each child's box where it lies now, in the flow's child order: a text already fitted to the inner width, a figure already given it, neither turned. Null for a child that takes no room (one the caller cannot measure), which is stacked as if absent: no height and no gap of its own
 * @returns One position per entry of `childBoxes`, and the height: `2 * padding` plus the stacked heights and the gaps between them, or `2 * padding + FLOW_EMPTY_CONTENT_HEIGHT` when no child takes room
 */
export const calcFlowLayout = (
	flow: FlowFrame,
	childBoxes: readonly (Rect | null)[],
): FlowLayout => {
	const innerLeft = flow.x + flow.padding;
	const contentTop = flow.y + flow.padding;
	// Offset below the content top, so the height is the sum itself rather than a
	// difference of two world coordinates.
	let stackedHeight = 0;
	let stackedCount = 0;
	const childPositions = childBoxes.map((box): Point | null => {
		if (box === null) {
			return null;
		}
		if (stackedCount > 0) {
			stackedHeight += flow.gap;
		}
		const position = { x: innerLeft, y: contentTop + stackedHeight };
		stackedHeight += box.height;
		stackedCount += 1;
		return position;
	});
	const contentHeight =
		stackedCount === 0 ? FLOW_EMPTY_CONTENT_HEIGHT : stackedHeight;
	return { childPositions, height: 2 * flow.padding + contentHeight };
};
