import type { SlotPair } from "./createSlotColumns";
import { isStraightStep } from "./isStraightStep";
import type { ContainerSlots, RankSlot } from "./listRankSlots";

/** Every two slots next to each other in a run of them, the earlier row's first. */
export const pairUp = (slots: readonly RankSlot[]): SlotPair[] =>
	slots
		.slice(1)
		.map((slot, index) =>
			slots[index].row < slot.row ? [slots[index], slot] : [slot, slots[index]],
		);

/** What makes one line of each side of a container, over all the rows it spans. */
export const listContainerSidePairs = (
	containers: Iterable<ContainerSlots>,
): SlotPair[] =>
	[...containers].flatMap(({ start, end }) => [
		...pairUp(start),
		...pairUp(end),
	]);

/** What keeps the steps of the routes that are straight as placed straight. */
export const listStraightPairs = (
	routes: Iterable<readonly RankSlot[]>,
): SlotPair[] =>
	[...routes]
		.flatMap(pairUp)
		.filter(([earlier, later]) => isStraightStep(earlier.across, later.across));
