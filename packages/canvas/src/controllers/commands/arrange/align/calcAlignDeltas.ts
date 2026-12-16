import { unionBoundingBoxes } from "@jiscribe/geometry";
import type { BoundingBox, Point } from "@jiscribe/geometry";

/** The line of the reference box each unit is brought onto. */
export type AlignEdge =
	"left" | "horizontalCenter" | "right" | "top" | "verticalCenter" | "bottom";

/** Where an edge lies on a box, read along the axis the edge is measured on. */
const readEdge = (box: BoundingBox, edge: AlignEdge): number => {
	switch (edge) {
		case "left":
			return box.left;
		case "horizontalCenter":
			return (box.left + box.right) / 2;
		case "right":
			return box.right;
		case "top":
			return box.top;
		case "verticalCenter":
			return (box.top + box.bottom) / 2;
		case "bottom":
			return box.bottom;
	}
};

const isHorizontalEdge = (edge: AlignEdge): boolean =>
	edge === "left" || edge === "horizontalCenter" || edge === "right";

/**
 * How far each box moves so that its `edge` lies on the same edge of the box
 * around all of them; along that edge's axis only, the other component 0.
 *
 * @param boxes - The units' axis-aligned boxes, in canvas coordinates
 * @returns One delta per box, in the order given; empty for no boxes
 */
export const calcAlignDeltas = (
	boxes: readonly BoundingBox[],
	edge: AlignEdge,
): Point[] => {
	const reference = unionBoundingBoxes(boxes);
	if (reference === null) {
		return [];
	}
	const target = readEdge(reference, edge);
	const isHorizontal = isHorizontalEdge(edge);
	return boxes.map((box) => {
		const offset = target - readEdge(box, edge);
		return isHorizontal ? { x: offset, y: 0 } : { x: 0, y: offset };
	});
};
