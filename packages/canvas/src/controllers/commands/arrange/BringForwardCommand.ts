import type { ParentState } from "../../../states/objects/base/ParentState";
import { isArrangeableSelection } from "../../utils/isArrangeableSelection";
import type { ExecutableCommand } from "../CommandTypes";

export const BringForwardCommand: ExecutableCommand = {
	id: "bringForward",
	label: { en: "Bring Forward", ja: "前面へ移動" },
	category: "arrange",
	shortcuts: {
		mac: [{ key: "]", meta: true }],
		win: [{ key: "]", ctrl: true }],
		default: [{ key: "]", ctrl: true }],
	},

	canExecute: (state) => {
		return isArrangeableSelection(state);
	},

	execute: (state) => {
		const selectedIds = state.selection.objectIds;
		const commonParentId = state.objects[selectedIds[0]]?.parentId;
		const sourceIds =
			commonParentId != null
				? (state.objects[commonParentId] as ParentState).childIds
				: state.rootIds;

		const selectedSet = new Set(selectedIds);
		const updatedIds = [...sourceIds];
		for (let i = updatedIds.length - 2; i >= 0; i--) {
			const id = updatedIds[i];
			if (selectedSet.has(id) && !selectedSet.has(updatedIds[i + 1])) {
				[updatedIds[i], updatedIds[i + 1]] = [updatedIds[i + 1], updatedIds[i]];
			}
		}

		if (commonParentId == null) {
			return {
				...state,
				rootIds: updatedIds,
				commitVersion: state.commitVersion + 1,
			};
		}

		const parent = state.objects[commonParentId] as ParentState;
		return {
			...state,
			objects: {
				...state.objects,
				[commonParentId]: { ...parent, childIds: updatedIds },
			},
			commitVersion: state.commitVersion + 1,
		};
	},
};
