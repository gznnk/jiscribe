import { CopyCommand } from "./CopyCommand";
import { DeleteCommand } from "./DeleteCommand";
import { copyPickedParts } from "./utils/copyPickedParts";
import type { CanvasControllerState } from "../../CanvasTypes";
import { commitPartWrite } from "../../parts/utils/commitPartWrite";
import { getSelectedConnectorId } from "../../selection/readers/getSelectedConnectorId";
import type { PickedParts } from "../../selection/readers/readPickedParts";
import { readPickedParts } from "../../selection/readers/readPickedParts";
import type { ExecutableCommand } from "../CommandTypes";

/** Whether two `list` answers name the same parts in the same order; two kinds declaring no `list` count as equal. */
const isSamePartList = (
	before: readonly string[] | undefined,
	after: readonly string[] | undefined,
): boolean =>
	before === after ||
	(before !== undefined &&
		after !== undefined &&
		before.length === after.length &&
		before.every((partId, index) => partId === after[index]));

/**
 * Empties the picked parts through their kind's `delete`, after the copy has
 * been put on the clipboard. The pick stays while the kind's `list` names the
 * same parts after the deletion as before (a table's cells emptied), and goes
 * otherwise, as Delete drops it: a renumbering kind would leave it on other parts.
 */
const deletePickedParts = (
	state: CanvasControllerState,
	picked: PickedParts,
): CanvasControllerState => {
	const { object, partKind, pick } = picked;
	const deletion = partKind.delete?.(object, pick.partIds) ?? null;
	if (deletion === null) {
		return state;
	}
	const keepsPick = isSamePartList(
		partKind.list?.(object),
		partKind.list?.(deletion.object),
	);
	return commitPartWrite(
		state,
		deletion,
		keepsPick ? state.selection.part : null,
	);
};

/**
 * Cut command: copies the current selection to the clipboard and then deletes it.
 * Composes CopyCommand and DeleteCommand. Parts picked inside the object, where
 * their kind declares a `copy`, are copied and then emptied through the kind's
 * `delete` instead (ObjectPartKindDefinition.copy).
 */
export const CutCommand: ExecutableCommand = {
	id: "cut",
	label: { en: "Cut", ja: "切り取り" },
	category: "edit",
	shortcuts: {
		mac: [{ code: "KeyX", meta: true }],
		win: [{ code: "KeyX", ctrl: true }],
		default: [{ code: "KeyX", ctrl: true }],
	},

	// Offered where Copy is, which it composes: not for a lone connector.
	canExecute: (state) =>
		state.selection.objectIds.length > 0 &&
		getSelectedConnectorId(state) === null,

	execute: (state, registries) => {
		const picked = readPickedParts(state, registries);
		if (picked?.partKind.copy !== undefined) {
			const clipboard = copyPickedParts(picked, picked.partKind.copy);
			// A refused copy cuts nothing, rather than falling back to the object.
			if (clipboard === null) {
				return state;
			}
			return deletePickedParts(
				{ ...state, internalClipboard: clipboard },
				picked,
			);
		}

		// Drop the part selection before composing. Otherwise CopyCommand copies the
		// entire polyline while DeleteCommand deletes only a single vertex, producing
		// an asymmetric result.
		const stateWithClipboard = CopyCommand.execute(
			{
				...state,
				selection: { ...state.selection, part: null },
			},
			registries,
		);
		return DeleteCommand.execute(stateWithClipboard, registries);
	},
};
