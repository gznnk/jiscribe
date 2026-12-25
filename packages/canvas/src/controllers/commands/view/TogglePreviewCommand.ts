import type { ExecutableCommand } from "../CommandTypes";
import { enterPreview, leavePreview } from "./utils/previewTransitions";

/**
 * Enters or leaves the preview the toolbar's toggle offers (`previewOwner:
 * "toggle"`), where nothing is edited (isPreviewing). A view command, so it stays
 * runnable in preview, where every other category is refused (handleCommand).
 *
 * Unavailable while the host holds the canvas in preview through `viewOnly`,
 * which only the host can end, and while a drag is under way, so a key or a
 * press never switches mid-pan. No keyboard shortcut, so no key enters it.
 */
export const TogglePreviewCommand: ExecutableCommand = {
	id: "togglePreview",
	label: { en: "Preview", ja: "プレビュー" },
	category: "view",

	canExecute: (state) => state.previewOwner !== "host" && state.drag === null,

	execute: (state, registries) =>
		state.previewOwner === "toggle"
			? leavePreview(state)
			: enterPreview(state, registries, "toggle"),
};
