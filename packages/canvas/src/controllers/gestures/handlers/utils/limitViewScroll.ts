import type { CanvasControllerState } from "../../../CanvasTypes";
import type { CanvasRegistries } from "../../../registries/CanvasRegistries";
import { clampScrolledCamera } from "../../../utils/camera/clampScrolledCamera";
import { isSameCamera } from "../../../utils/camera/isSameCamera";
import { readScrollWall } from "../../../utils/camera/readScrollWall";
import { isPanKeyPan } from "../../../utils/uiState/panKeyState";
import { isPreviewPanTarget } from "../../../utils/uiState/previewState";
import type { Gesture } from "../../recognizer/GestureRecognizerTypes";

/**
 * Whether this gesture is one of the deliberate view scrolls the limit applies
 * to: the wheel (Ctrl held makes it a zoom, which is never limited), the grab
 * pan of a middle-/right-button drag, the one-finger touch pan, the pan of any
 * drag not on a menu in preview, the Space pan, and the fling a released pan
 * leaves behind.
 *
 * Every other way the view moves is left alone — the scroll a drag carries with
 * it (the wheel turned mid-drag, a drag held at the container edge), a zoom, a
 * host camera. Limiting those would take back scrolling the user asked for: a
 * drag's own scroll would snap away the moment the drag ended, which is the
 * opposite of what dragging to the edge is for.
 */
const isViewScroll = (
	gesture: Gesture,
	previousState: CanvasControllerState,
): boolean => {
	switch (gesture.type) {
		case "wheel":
			return !gesture.mods.ctrl;
		case "inertialScroll":
			return true;
		case "dragStart":
		case "drag":
			// Middle/right button is the grab pan; a one-finger touch drag on the
			// background pans too (both routed by CanvasEventHandler), and in
			// preview so does every drag not on a menu, and a Space pan
			// (handleGesture's routing).
			return (
				gesture.button === 1 ||
				gesture.button === 2 ||
				(gesture.pointerType === "touch" && gesture.targetKind === "canvas") ||
				isPreviewPanTarget(previousState, gesture.targetKind) ||
				isPanKeyPan(previousState, gesture)
			);
		default:
			return false;
	}
};

/**
 * The state with the view held inside the scroll limit, if this gesture is one
 * the limit applies to and it actually moved the view.
 *
 * The last step of handleGesture, so every gesture that moves the camera passes
 * through one limit rather than each handler carrying its own. The wall is read
 * here rather than at mount (readScrollWall): the host's setting is fixed, but the
 * document's declaration travels with whatever document is loaded. A wall found is
 * kept, and read again when the objects, the `view` or the outer document around
 * them have changed since — lazily, because a drag rewrites `objects` every frame
 * while no view scroll can be in progress, and measuring walks every object. An
 * unwalled canvas keeps nothing: reading that there is no wall measures nothing.
 *
 * @param nextState - State as the gesture's handlers left it
 * @param previousState - State before the gesture: tells whether the camera
 *   moved at all, and is where a view already outside the limit is held to (see
 *   {@link clampScrolledCamera})
 * @param gesture - The gesture just handled; decides whether the limit applies
 * @param registries - Supplies the visual bounds the extent is measured with, so
 *   the wall accounts for what a shape draws outside its geometry box
 */
export const limitViewScroll = (
	nextState: CanvasControllerState,
	previousState: CanvasControllerState,
	gesture: Gesture,
	registries: CanvasRegistries,
): CanvasControllerState => {
	const { scrollLimit } = nextState;
	if (
		!isViewScroll(gesture, previousState) ||
		isSameCamera(nextState.viewport, previousState.viewport)
	) {
		return nextState;
	}

	const outer = nextState.enteredCanvas?.outer ?? null;
	const measured =
		scrollLimit.measuredFrom === nextState.objects &&
		scrollLimit.measuredView === nextState.view &&
		scrollLimit.measuredOuter === outer
			? scrollLimit
			: {
					hostConfig: scrollLimit.hostConfig,
					rect: readScrollWall(nextState, registries),
					measuredFrom: nextState.objects,
					measuredView: nextState.view,
					measuredOuter: outer,
				};
	if (measured.rect === null) {
		return nextState;
	}

	const camera = clampScrolledCamera(
		nextState.viewport,
		previousState.viewport,
		measured.rect,
	);
	if (measured === scrollLimit && isSameCamera(nextState.viewport, camera)) {
		return nextState;
	}
	return {
		...nextState,
		scrollLimit: measured,
		viewport: { ...nextState.viewport, ...camera },
	};
};
