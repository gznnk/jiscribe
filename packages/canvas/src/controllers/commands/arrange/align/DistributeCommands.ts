import { calcDistributeDeltas } from "@jiscribe/doc";
import type { DistributeAxis } from "@jiscribe/doc";

import {
	canAlignSelection,
	collectAlignUnits,
	moveAlignUnits,
} from "./alignUnits";
import type { ExecutableCommand } from "../../CommandTypes";

/** Fewest units spacing means anything for: two ends and one between. */
const MIN_DISTRIBUTE_UNITS = 3;

export const DISTRIBUTE_COMMAND_IDS = {
	horizontal: "distributeHorizontally",
	vertical: "distributeVertically",
} as const satisfies Record<DistributeAxis, string>;

const DISTRIBUTE_COMMAND_LABELS: Record<
	DistributeAxis,
	{ en: string; ja: string }
> = {
	horizontal: { en: "Distribute Horizontally", ja: "左右に等間隔で配置" },
	vertical: { en: "Distribute Vertically", ja: "上下に等間隔で配置" },
};

/**
 * Factory for a command spacing the selected objects evenly along one axis,
 * in the order of their leading edge, the first and the last in that order
 * staying where they are (calcDistributeDeltas).
 */
const createDistributeCommand = (axis: DistributeAxis): ExecutableCommand => ({
	id: DISTRIBUTE_COMMAND_IDS[axis],
	label: DISTRIBUTE_COMMAND_LABELS[axis],
	category: "arrange",
	canExecute: (state) => canAlignSelection(state, MIN_DISTRIBUTE_UNITS),
	execute: (state, registries) => {
		const units = collectAlignUnits(state);
		if (units.length < MIN_DISTRIBUTE_UNITS) {
			return state;
		}
		const deltas = calcDistributeDeltas(
			units.map(({ box }) => box),
			axis,
		).map((delta) =>
			axis === "horizontal" ? { x: delta, y: 0 } : { x: 0, y: delta },
		);
		return moveAlignUnits(state, registries, units, deltas);
	},
});

/** The 2 distribute commands, horizontal first. */
export const distributeCommands: ExecutableCommand[] = [
	createDistributeCommand("horizontal"),
	createDistributeCommand("vertical"),
];
