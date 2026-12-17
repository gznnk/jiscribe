import type { CanvasControllerState } from "../../CanvasTypes";
import { computeDuplicateOffset } from "./utils/computeDuplicateOffset";
import { createMultiSelectGroup } from "../../selection/readers/createMultiSelectGroup";
import { getSelectedConnectorId } from "../../selection/readers/getSelectedConnectorId";
import { getSelectionCenter } from "../../selection/readers/getSelectionCenter";
import { calcViewportToRevealObjects } from "../../utils/camera/calcViewportToRevealObjects";
import { resolveScrollWallPadding } from "../../utils/camera/resolveScrollWallPadding";
import { insertSelectionDuplicates } from "../../utils/insertSelectionDuplicates";
import type { ExecutableCommand } from "../CommandTypes";

export const DuplicateCommand: ExecutableCommand = {
	id: "duplicate",
	label: { en: "Duplicate", ja: "複製" },
	category: "edit",
	shortcuts: {
		mac: [{ code: "KeyD", meta: true }],
		win: [{ code: "KeyD", ctrl: true }],
		default: [{ code: "KeyD", ctrl: true }],
	},

	// Not offered for a lone connector: a connector is duplicated as part of the
	// shapes it runs between (collectConnectorsAttachedToSelection), never on its
	// own.
	canExecute: (state) =>
		state.selection.objectIds.length > 0 &&
		getSelectedConnectorId(state) === null,

	execute: (state, registries) => {
		const { objectIds: selectedIds } = state.selection;

		// ── 1. Compute the offset (move-aware) ────────────────────────────────────
		const offset = computeDuplicateOffset(state);

		// ── 2. Copy the selection into the document ──────────────────────────────
		const {
			objects: mergedObjects,
			rootIds: updatedRootIds,
			newObjectIds,
		} = insertSelectionDuplicates(
			selectedIds,
			state.objects,
			state.rootIds,
			offset,
			registries.objectBehavior,
		);

		// ── 3. Assemble the state ─────────────────────────────────────────────────
		// The parent group's frame is settled after the command
		// (groupFrameSettleStep); the center below reads the clones alone.
		const nextState: CanvasControllerState = {
			...state,
			objects: mergedObjects,
			rootIds: updatedRootIds,
			selection: { objectIds: newObjectIds, part: null },
			multiSelectGroup: createMultiSelectGroup(
				newObjectIds,
				mergedObjects,
				registries,
				null,
			),
			commitVersion: state.commitVersion + 1,
		};

		// ── 4. Update lastDuplicate (for the next move-aware offset calculation) ──────
		const newCenter = getSelectionCenter(nextState, newObjectIds);

		// ── 5. Pan to the copies when they land off screen ────────────────────────
		// Here rather than in the reducer: the context menu, toolbar and object
		// menu run Duplicate through handleCommand inside a GESTURE, which never
		// reaches a reducer-level reveal. The clones carry the content inputs of
		// their settled originals, so they measure the same before the settling.
		const viewport = calcViewportToRevealObjects(
			state.viewport,
			newObjectIds,
			mergedObjects,
			registries,
			resolveScrollWallPadding(state.scrollLimit.hostConfig, state.view),
		);

		return {
			...nextState,
			viewport,
			lastDuplicate: newCenter
				? { newIds: newObjectIds, cx: newCenter.cx, cy: newCenter.cy, offset }
				: null,
		};
	},
};
