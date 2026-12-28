import type { CanvasControllerState } from "../../../CanvasTypes";
import { OpenCanvasCommand } from "../../../commands/view/OpenCanvasCommand";
import type { ICanvasRegistries } from "../../../registries/ICanvasRegistries";
import { canOpenCanvasScreen } from "../../../utils/canOpenCanvasScreen";
import { closeStencilPopups } from "../../../utils/uiState/closeStencilPopups";

/**
 * Asks for a double-clicked `canvas` object to be opened on a screen of its own
 * (`crossDocumentRequest`), and makes it the only selected object. Opens what
 * OpenCanvasCommand opens, so a canvas without that command offers no way in
 * here either.
 *
 * @param state - Canvas state with any pending text edit already committed
 * @param canvasId - Id of the object to open; the caller has checked that it
 *   names a `canvas` object
 * @param registries - Per-canvas registries, asked whether the command is there
 * @returns `state` itself when the canvas may not be opened now
 */
export const requestOpenCanvas = (
	state: CanvasControllerState,
	canvasId: string,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	if (
		registries.command.get(OpenCanvasCommand.id) === undefined ||
		!canOpenCanvasScreen(state)
	) {
		return state;
	}
	return {
		...state,
		// The preceding click leaves a multi-selection it lands in as it was.
		selection: { objectIds: [canvasId], part: null },
		multiSelectGroup: null,
		objectMenuOpenId: null,
		...closeStencilPopups(),
		crossDocumentRequest: { kind: "openCanvas", canvasId },
	};
};
