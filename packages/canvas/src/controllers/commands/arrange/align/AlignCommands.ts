import { calcAlignDeltas, isHorizontalAlignEdge } from "@jiscribe/doc";
import type { AlignEdge } from "@jiscribe/doc";

import {
	canAlignSelection,
	collectAlignUnits,
	moveAlignUnits,
} from "./alignUnits";
import type { ExecutableCommand } from "../../CommandTypes";

/** Fewest units aligning means anything for. */
const MIN_ALIGN_UNITS = 2;

export const ALIGN_COMMAND_IDS = {
	left: "alignLeft",
	centerX: "alignHorizontalCenter",
	right: "alignRight",
	top: "alignTop",
	centerY: "alignVerticalCenter",
	bottom: "alignBottom",
} as const satisfies Record<AlignEdge, string>;

const ALIGN_COMMAND_LABELS: Record<AlignEdge, { en: string; ja: string }> = {
	left: { en: "Align Left", ja: "左揃え" },
	centerX: { en: "Align Horizontal Center", ja: "左右中央揃え" },
	right: { en: "Align Right", ja: "右揃え" },
	top: { en: "Align Top", ja: "上揃え" },
	centerY: { en: "Align Vertical Center", ja: "上下中央揃え" },
	bottom: { en: "Align Bottom", ja: "下揃え" },
};

/**
 * Factory for a command moving each selected object along one axis so that its
 * `edge` lies on that edge of the box around them all.
 */
const createAlignCommand = (edge: AlignEdge): ExecutableCommand => ({
	id: ALIGN_COMMAND_IDS[edge],
	label: ALIGN_COMMAND_LABELS[edge],
	category: "arrange",
	canExecute: (state) => canAlignSelection(state, MIN_ALIGN_UNITS),
	execute: (state, registries) => {
		const units = collectAlignUnits(state);
		if (units.length < MIN_ALIGN_UNITS) {
			return state;
		}
		const isHorizontal = isHorizontalAlignEdge(edge);
		const deltas = calcAlignDeltas(
			units.map(({ box }) => box),
			edge,
		).map((delta) => (isHorizontal ? { x: delta, y: 0 } : { x: 0, y: delta }));
		return moveAlignUnits(state, registries, units, deltas);
	},
});

const ALIGN_EDGES: AlignEdge[] = [
	"left",
	"centerX",
	"right",
	"top",
	"centerY",
	"bottom",
];

/** The 6 align commands. */
export const alignCommands: ExecutableCommand[] =
	ALIGN_EDGES.map(createAlignCommand);
