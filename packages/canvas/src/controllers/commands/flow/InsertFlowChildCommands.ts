import {
	FLOW_INSERT_COMMAND_IDS,
	type FlowInsertChildType,
	isFlowInsertChildTypeRegistered,
} from "./flowInsertChildTypes";
import { insertFlowChild } from "./insertFlowChild";
import type { LocaleMessages } from "../../../foundation/i18n/resolveLocaleMessages";
import type { ExecutableCommand } from "../CommandTypes";

/**
 * A command putting a new child of the type into a flow at the place the open
 * "+" menu was opened for (`contextMenuPosition.flowInsert`), which it reads from
 * the state rather than carrying. Unavailable anywhere else — with no such place,
 * or when the canvas does not register the type — so no other surface listing or
 * running commands can reach it. A place gone stale, or a text edit open, runs it
 * to no effect (insertFlowChild).
 */
const createInsertFlowChildCommand = (
	childType: FlowInsertChildType,
	label: LocaleMessages<string>,
): ExecutableCommand => ({
	id: FLOW_INSERT_COMMAND_IDS[childType],
	label,
	category: "edit",

	canExecute: (state, registries) =>
		state.contextMenuPosition?.flowInsert !== undefined &&
		isFlowInsertChildTypeRegistered(childType, registries),

	execute: (state, registries) => {
		const target = state.contextMenuPosition?.flowInsert;
		if (target === undefined) {
			return state;
		}
		return insertFlowChild(state, target, childType, registries) ?? state;
	},
});

/** Puts an empty paragraph in and opens its editor (insertFlowChild). */
export const InsertFlowParagraphCommand = createInsertFlowChildCommand("text", {
	en: "Paragraph",
	ja: "段落",
});

/** Puts an empty figure in and selects it (insertFlowChild). */
export const InsertFlowFigureCommand = createInsertFlowChildCommand("figure", {
	en: "Figure",
	ja: "図",
});
