import type { Rect } from "@jiscribe/geometry";

import { calcFlowLayout } from "./calcFlowLayout";
import type { FlowFrame } from "./readFlowFrame";

/** A place a child can be put into a flow, as {@link calcFlowInsertSlots} finds it. */
export type FlowInsertSlot = {
	/** Where in the flow's child order a child put here goes: 0 before the first, the child count after the last. */
	index: number;
	/** The middle of the room the place stands for, in world px, on the stack {@link calcFlowLayout} lays out. */
	y: number;
};

/**
 * The places a child can be put into a flow, top to bottom: above the first child
 * that takes room, in the middle of the top padding (the top edge when the padding is
 * 0); between two of them, in the middle of the gap; and below the last, in the middle
 * of the bottom padding. A flow in which no child takes room has the one place, index
 * 0, in the middle of its box. Read off the stack {@link calcFlowLayout} lays out, so
 * the places are those of a flow laid out whatever the boxes say of where the children
 * lie now.
 *
 * @param flow - The flow's own frame and spacing (readFlowFrame), as calcFlowLayout takes it
 * @param childBoxes - Each child's box in the flow's child order, as calcFlowLayout takes them. Null for a child that takes no room: it has no place of its own, the place after it carrying the index of the child that follows (the child count when none does)
 * @returns One place per child taking room, plus one; ascending in both `index` and `y`
 */
export const calcFlowInsertSlots = (
	flow: FlowFrame,
	childBoxes: readonly (Rect | null)[],
): FlowInsertSlot[] => {
	const { childPositions, height } = calcFlowLayout(flow, childBoxes);
	const halfPadding = flow.padding / 2;
	const slots: FlowInsertSlot[] = [];
	// The bottom of the child stacked last, null before the first.
	let stackedBottom: number | null = null;
	childPositions.forEach((position, index) => {
		const box = childBoxes[index];
		if (position === null || box === null) {
			return;
		}
		slots.push({
			index,
			y:
				stackedBottom === null
					? position.y - halfPadding
					: (stackedBottom + position.y) / 2,
		});
		stackedBottom = position.y + box.height;
	});
	slots.push({
		index: childBoxes.length,
		y:
			stackedBottom === null
				? flow.y + height / 2
				: stackedBottom + halfPadding,
	});
	return slots;
};
