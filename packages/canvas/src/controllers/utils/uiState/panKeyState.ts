import type { CanvasControllerState } from "../../CanvasTypes";

/**
 * Whether this press is a Space pan: a mouse or pen primary-button press not on
 * a menu, while Space is held (`isPanKeyHeld`) or once its drag has become a pan.
 * The second half keeps a pan going after Space is let go mid-drag; outside
 * preview a mouse or pen primary-button drag is a pan only through this. The one
 * place the rule is written; the router, the canvas handler, the fling policy
 * and the scroll wall all read it, as they read isPreviewPanTarget.
 *
 * @param state - Only `isPanKeyHeld` and `drag` are read
 * @param press - The event's fields fixed at pointerdown: `button` (DOM button
 *   number; -1 on a hover, which never pans), `pointerType` (undefined counts as
 *   a mouse; a touch press is never a Space pan, its background pan going its
 *   own way) and `targetKind` (undefined for a press with no [data-kind]
 *   ancestor, which pans too)
 */
export const isPanKeyPan = (
	state: Pick<CanvasControllerState, "isPanKeyHeld" | "drag">,
	press: {
		button: number;
		pointerType?: string;
		targetKind?: string;
	},
): boolean =>
	press.button === 0 &&
	press.pointerType !== "touch" &&
	press.targetKind !== "menu" &&
	(state.isPanKeyHeld || state.drag?.kind === "pan");
