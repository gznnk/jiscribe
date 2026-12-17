import type { CanvasControllerState } from "../../../../CanvasTypes";
import { isPanKeyPan } from "../../../../utils/uiState/panKeyState";
import { isPreviewPanTarget } from "../../../../utils/uiState/previewState";

/**
 * Whether a released drag was a pan that should fling on. Injected into the
 * GestureRecognizer as its shouldFlingFromDrag policy, wrapped in a closure
 * that supplies canvasState, the same split as isViewportPanDrag.
 *
 * A middle- or right-button drag pans wherever it lands (CanvasEventHandler),
 * so it always flings. In preview a mouse or pen primary-button drag pans too,
 * on every target not a menu (isPreviewPanTarget, the rule isViewportPanDrag
 * reads too), and so does a Space pan (isPanKeyPan), released or not. A touch
 * pan never flings.
 *
 * @param button - DOM button number fixed at pointerdown (0 left / 1 middle /
 *   2 right)
 * @param pointerType - `"mouse"` / `"pen"` / `"touch"` fixed at pointerdown;
 *   undefined counts as a mouse
 * @param targetKind - The drag's data-kind target fixed at pointerdown; a
 *   primary-button drag on a menu is the menu's own, not a pan
 * @param canvasState - Current controller state; only `previewOwner`,
 *   `isPanKeyHeld` and `drag` are consulted
 */
export const isFlingablePanDrag = (
	button: number,
	pointerType: string | undefined,
	targetKind: string | undefined,
	canvasState: CanvasControllerState,
): boolean =>
	button === 1 ||
	button === 2 ||
	(button === 0 &&
		pointerType !== "touch" &&
		isPreviewPanTarget(canvasState, targetKind)) ||
	isPanKeyPan(canvasState, { button, pointerType, targetKind });
