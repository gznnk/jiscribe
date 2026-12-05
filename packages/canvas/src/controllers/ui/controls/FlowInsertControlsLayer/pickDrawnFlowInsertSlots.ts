import type { FlowInsertSlot } from "@jiscribe/doc/rules/flow/calcFlowInsertSlots";

/**
 * The places of a flow whose "+" is drawn. Walking top to bottom, a place is kept
 * only when it lies at least `minSpacing` below the last one kept, so zoomed out the
 * buttons thin out rather than pile up; the last place (after the last child) is
 * always kept, taking the place of the one kept before it when the two are closer
 * than that. Of what is kept, the places outside `visibleRange` are left out.
 *
 * @param slots - The flow's places, ascending in `y` (calcFlowInsertSlots)
 * @param minSpacing - The least distance between two buttons' centres, in world px; 0 keeps every place
 * @param visibleRange - The world y range buttons are drawn in, already widened by what a button reaching into it from outside needs
 * @returns The places to draw, in the order given; empty when `slots` is
 */
export const pickDrawnFlowInsertSlots = (
	slots: readonly FlowInsertSlot[],
	minSpacing: number,
	visibleRange: { top: number; bottom: number },
): FlowInsertSlot[] => {
	const kept: FlowInsertSlot[] = [];
	for (const slot of slots) {
		const lastKept = kept.at(-1);
		if (lastKept === undefined || slot.y - lastKept.y >= minSpacing) {
			kept.push(slot);
		}
	}
	const lastSlot = slots.at(-1);
	if (lastSlot !== undefined && kept.at(-1) !== lastSlot) {
		kept[kept.length - 1] = lastSlot;
	}
	return kept.filter(
		(slot) => slot.y >= visibleRange.top && slot.y <= visibleRange.bottom,
	);
};
