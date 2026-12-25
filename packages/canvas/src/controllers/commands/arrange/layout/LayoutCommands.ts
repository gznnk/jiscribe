import type { LayoutDirection } from "@jiscribe/layout";

import { applyLayoutResult } from "./applyLayoutResult";
import { createStateConnectPlacesReader } from "./createStateConnectPlacesReader";
import { hasLayoutScope, resolveLayoutScope } from "./resolveLayoutScope";
import { isSameJsonValue } from "../../../../states/canvas/utils/isSameJsonValue";
import type { CanvasControllerState } from "../../../CanvasTypes";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { createMultiSelectGroup } from "../../../selection/readers/createMultiSelectGroup";
import { reconcileConnectorVertices } from "../../../utils/reconcileConnectorVertices";
import type { ExecutableCommand } from "../../CommandTypes";

/** Directions offered as commands; the other two are left to the AI tool. */
type CommandLayoutDirection = Extract<LayoutDirection, "TB" | "LR">;

const LAYOUT_COMMAND_IDS: Record<CommandLayoutDirection, string> = {
	TB: "layoutTopToBottom",
	LR: "layoutLeftToRight",
};

const LAYOUT_COMMAND_LABELS: Record<
	CommandLayoutDirection,
	{ en: string; ja: string }
> = {
	TB: { en: "Auto layout (top to bottom)", ja: "自動整列（上から下）" },
	LR: { en: "Auto layout (left to right)", ja: "自動整列（左から右）" },
};

/**
 * Arrange what resolveLayoutScope picks, placement and stacking order in one commit, or
 * return `state` itself when that would change neither, so running it twice leaves no
 * empty history entry and asks for no save. The connectors it can give no route go to
 * console.warn.
 */
const executeLayout = (
	state: CanvasControllerState,
	registries: ICanvasRegistries,
	direction: CommandLayoutDirection,
): CanvasControllerState => {
	const placesOf = createStateConnectPlacesReader(state.objects, registries);
	const graphs = resolveLayoutScope(state, placesOf, registries);
	if (graphs.length === 0) {
		return state;
	}
	const { objects, rootIds, writtenIds, unroutedIds, restackedParentIds } =
		applyLayoutResult(state, graphs, direction, placesOf, registries);
	if (unroutedIds.length > 0) {
		console.warn(
			`Command ${LAYOUT_COMMAND_IDS[direction]} left connectors to the default route, with no way around the shapes between or the diagram too large to route them all: ${unroutedIds.join(", ")}`,
		);
	}
	// Compared after the vertex pass the reducer runs on every commit
	// (reconcileConnectorVerticesIfCommitted): the corners stored last time are the
	// drawn ones, not the layout's.
	const laidOut = reconcileConnectorVertices(
		{ ...state, objects, rootIds },
		registries,
	);
	if (
		isSameJsonValue(laidOut.rootIds, state.rootIds) &&
		[...writtenIds, ...restackedParentIds].every((id) =>
			isSameJsonValue(laidOut.objects[id], state.objects[id]),
		)
	) {
		return state;
	}
	return {
		...laidOut,
		multiSelectGroup:
			state.multiSelectGroup === null
				? null
				: createMultiSelectGroup(
						state.selection.objectIds,
						laidOut.objects,
						registries,
						state.multiSelectGroup,
					),
		commitVersion: state.commitVersion + 1,
	};
};

/**
 * Factory for an automatic layout command running one way. The selection stays as
 * it was; the multi-select frame is rebuilt around where the objects went.
 */
const createLayoutCommand = (
	direction: CommandLayoutDirection,
): ExecutableCommand => ({
	id: LAYOUT_COMMAND_IDS[direction],
	label: LAYOUT_COMMAND_LABELS[direction],
	busyLabel: { en: "Arranging…", ja: "整列しています…" },
	category: "arrange",
	canExecute: (state, registries) =>
		state.mode.kind !== "textEdit" && hasLayoutScope(state, registries),
	execute: (state, registries) => executeLayout(state, registries, direction),
});

export const LayoutTopToBottomCommand = createLayoutCommand("TB");

export const LayoutLeftToRightCommand = createLayoutCommand("LR");
