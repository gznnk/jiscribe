import type { CanvasControllerState } from "../../CanvasTypes";

/**
 * Whether the canvas is in preview: a drag pans, the wheel and pinch zoom, a
 * click on a link opens it, and nothing is edited or selected, whoever entered it.
 *
 * @param state - Only `previewOwner` is read
 */
export const isPreviewing = (
	state: Pick<CanvasControllerState, "previewOwner">,
): boolean => state.previewOwner !== null;

/**
 * Whether the canvas offers a way out of preview: only one the toolbar's
 * toggle entered. The host's `viewOnly` preview has none, since only the host
 * can end it.
 *
 * @param state - Only `previewOwner` is read
 */
export const isPreviewExitOffered = (
	state: Pick<CanvasControllerState, "previewOwner">,
): boolean => state.previewOwner === "toggle";

/**
 * Whether a press on this target pans in preview: every one not on a menu,
 * since handleGesture routes those to the background and a menu keeps its own
 * handler (that of a way out, PreviewExitButton or CloseCanvasButton). The one place
 * the rule is written; the router, the pinch and fling policies and the scroll wall
 * all read it.
 *
 * @param state - Only `previewOwner` is read; false whenever not previewing
 * @param targetKind - The press's data-kind target fixed at pointerdown;
 *   undefined for a press with no [data-kind] ancestor, which pans too
 */
export const isPreviewPanTarget = (
	state: Pick<CanvasControllerState, "previewOwner">,
	targetKind: string | undefined,
): boolean => isPreviewing(state) && targetKind !== "menu";
