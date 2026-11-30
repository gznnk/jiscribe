import type { Point } from "@jiscribe/geometry";

import type { CanvasControllerState } from "../../CanvasTypes";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import { getSelectedConnectorId } from "../../selection/readers/getSelectedConnectorId";
import { includesFlowChild } from "../../utils/flowSelectionRules";
import { moveSelection } from "../../utils/moveSelection";
import { updateAffectedGroupBounds } from "../../utils/updateAffectedGroupBounds";
import type { ExecutableCommand } from "../CommandTypes";

/** Normal move distance (canvas coordinates, px) */
const NUDGE_STEP = 1;
/** Move distance when Shift is held (canvas coordinates, px) */
const NUDGE_STEP_LARGE = 10;

/** Prefix of the coalesce key for consecutive nudges (a changed selection counts as a separate operation) */
const MOVE_COALESCE_PREFIX = "move";

export type NudgeDirection = "up" | "down" | "left" | "right";

const ARROW_CODE: Record<NudgeDirection, string> = {
	up: "ArrowUp",
	down: "ArrowDown",
	left: "ArrowLeft",
	right: "ArrowRight",
};

/** Display label per direction, in every locale the canvas ships (for the shortcuts list) */
const DIRECTION_LABEL: Record<NudgeDirection, { en: string; ja: string }> = {
	up: { en: "Move Up", ja: "上へ移動" },
	down: { en: "Move Down", ja: "下へ移動" },
	left: { en: "Move Left", ja: "左へ移動" },
	right: { en: "Move Right", ja: "右へ移動" },
};

/** Builds a move vector from a direction and distance (screen coordinates: down is +y) */
const calcNudgeDelta = (direction: NudgeDirection, step: number): Point => {
	switch (direction) {
		case "up":
			return { x: 0, y: -step };
		case "down":
			return { x: 0, y: step };
		case "left":
			return { x: -step, y: 0 };
		case "right":
			return { x: step, y: 0 };
	}
};

/**
 * Factory that creates a nudge command (moving the selection via arrow keys).
 * Produces one command per direction × normal/Shift (larger move) combination.
 */
const createMoveCommand = (
	direction: NudgeDirection,
	step: number,
): ExecutableCommand => {
	const isLarge = step === NUDGE_STEP_LARGE;
	// e.g. "Move Up" / "Move Up (10px)" (larger move when Shift is held). The
	// suffix reads the same in every locale, so it is appended rather than
	// spelled out per entry.
	const distanceSuffix = isLarge ? ` (${NUDGE_STEP_LARGE}px)` : "";
	const directionLabel = DIRECTION_LABEL[direction];
	return {
		id: `move-${direction}${isLarge ? "-large" : ""}`,
		label: {
			en: `${directionLabel.en}${distanceSuffix}`,
			ja: `${directionLabel.ja}${distanceSuffix}`,
		},
		category: "arrange",
		shortcuts: {
			default: [{ code: ARROW_CODE[direction], shift: isLarge }],
		},
		// Disabled during text editing so caret movement takes priority. A lone
		// connector is not nudged either: it follows its endpoints. Nor is an
		// object a flow stacks, the flow deciding where it sits.
		canExecute: (state: CanvasControllerState) =>
			state.selection.objectIds.length > 0 &&
			state.mode.kind !== "textEdit" &&
			getSelectedConnectorId(state) === null &&
			!includesFlowChild(state.selection.objectIds, state.objects),
		execute: (state: CanvasControllerState, registries: ICanvasRegistries) => {
			const { objects, multiSelectGroup } = moveSelection({
				selectedIds: state.selection.objectIds,
				srcObjects: state.objects,
				srcMultiSelectGroup: state.multiSelectGroup,
				delta: calcNudgeDelta(direction, step),
				objectBehavior: registries.objectBehavior,
			});
			// A nudge is a committing operation, so recompute and commit the parent group bounds each time.
			// The moveSelection result is a COW view, left one so the passes after this
			// narrow their scan to the moved IDs (collectCowChangedKeys); every route a
			// command result takes into history flattens it (the COMMAND reducer case,
			// handleGesture's close-out for a menu click).
			const moved = updateAffectedGroupBounds(
				{ ...state, objects, multiSelectGroup },
				state.selection.objectIds,
			);
			// Coalesce consecutive nudges to the same selection (including key repeat) into
			// a single undo. Since the selection IDs are part of the key, a changed target
			// automatically becomes a separate entry.
			// pending is set only together with a commit (the history layer consumes it and resets to null).
			return {
				...moved,
				commitVersion: state.commitVersion + 1,
				historyCoalesce: {
					...state.historyCoalesce,
					pending: `${MOVE_COALESCE_PREFIX}:${state.selection.objectIds.join(",")}`,
				},
			};
		},
	};
};

const NUDGE_DIRECTIONS: NudgeDirection[] = ["up", "down", "left", "right"];

/** The 8 move commands: up/down/left/right × normal/Shift */
export const moveCommands: ExecutableCommand[] = NUDGE_DIRECTIONS.flatMap(
	(direction) => [
		createMoveCommand(direction, NUDGE_STEP),
		createMoveCommand(direction, NUDGE_STEP_LARGE),
	],
);
