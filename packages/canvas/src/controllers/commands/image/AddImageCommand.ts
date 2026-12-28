import { isPreviewing } from "../../utils/uiState/previewState";
import type { Command } from "../CommandTypes";

/**
 * Definition-only command for adding an image the host's picker answers with:
 * registers the label and lets `CanvasConfig.commands` leave it out, while
 * execution stays a callback (waiting for the user to choose a file cannot be a
 * pure state transition — see useImagePick).
 */
export const AddImageCommand: Command = {
	id: "addImage",
	label: { en: "Add Image...", ja: "画像を追加..." },
	category: "edit",

	canExecute: (state) => !isPreviewing(state),
};
