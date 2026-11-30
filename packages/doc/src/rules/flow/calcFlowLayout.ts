import type { Dimensions, Point } from "@jiscribe/geometry";

/** Height of the content area of a flow stacking nothing, in px, kept for the placeholder drawn there. */
export const FLOW_EMPTY_CONTENT_HEIGHT = 40;

/** The fields of a flow its children are stacked by, all in world px. */
export type FlowLayoutFrame = {
	/** Left edge of the flow. */
	x: number;
	/** Top edge of the flow. */
	y: number;
	/** Width of the flow, padding included. */
	width: number;
	/** Room inside every edge. */
	padding: number;
	/** Room between two stacked children. */
	gap: number;
};

/** Where {@link calcFlowLayout} puts a flow's children, and how tall that makes it. */
export type FlowLayout = {
	/**
	 * The top-left each child's box is to be moved to, positionally matching the
	 * sizes given; null for a child given no size, which is left where it is.
	 */
	childPositions: (Point | null)[];
	/** The flow's height, padding included. */
	height: number;
};

/**
 * Stacks a flow's children top to bottom in the order given: each box's left edge
 * on the flow's left padding, a child narrower than the room inside the padding
 * staying left-aligned and a wider one running past it unshrunk, and each top
 * edge `gap` below the box before it. The one rule the canvas and the doc ops
 * both stack by.
 *
 * @param flow - The flow's own frame and spacing; only `x`, `y`, `padding` and `gap` place the children, `width` being the author's and none of the layout's business
 * @param childSizes - Each child's box as measured with its rotation applied (an axis-aligned box around the turned shape), in the flow's child order. Null for a child that takes no room — an object of a type the caller does not know — which is stacked as if absent: no height and no gap of its own
 * @returns One position per entry of `childSizes`, and the height: `2 * padding` plus the stacked heights and the gaps between them, or `2 * padding + FLOW_EMPTY_CONTENT_HEIGHT` when no child takes room
 */
export const calcFlowLayout = (
	flow: FlowLayoutFrame,
	childSizes: readonly (Dimensions | null)[],
): FlowLayout => {
	const left = flow.x + flow.padding;
	const contentTop = flow.y + flow.padding;
	// Offset below the content top, so the height is the sum itself rather than a
	// difference of two world coordinates.
	let stackedHeight = 0;
	let stackedCount = 0;
	const childPositions = childSizes.map((size): Point | null => {
		if (size === null) {
			return null;
		}
		if (stackedCount > 0) {
			stackedHeight += flow.gap;
		}
		const position = { x: left, y: contentTop + stackedHeight };
		stackedHeight += size.height;
		stackedCount += 1;
		return position;
	});
	const contentHeight =
		stackedCount === 0 ? FLOW_EMPTY_CONTENT_HEIGHT : stackedHeight;
	return { childPositions, height: 2 * flow.padding + contentHeight };
};
