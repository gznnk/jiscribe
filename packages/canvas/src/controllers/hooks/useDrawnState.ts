import { useLayoutEffect, useRef } from "react";

import type { CanvasControllerState } from "../CanvasTypes";

/**
 * The state a screen draws: the live one, or while nobody can see the screen, the one
 * it had as it went out of sight. An edit in an opened canvas changes the file's own
 * document under it, and drawing that anew each time would cost what drawing it in
 * sight does.
 *
 * @param state - The live state
 * @param isHeld - Whether the screen is out of sight and nothing is cloning it. On the
 *   render that turns it false the live state is drawn again, whatever changed in
 *   between
 * @returns The very state held, so what is memoized on parts of it holds
 */
export const useDrawnState = (
	state: CanvasControllerState,
	isHeld: boolean,
): CanvasControllerState => {
	const heldStateRef = useRef<CanvasControllerState | null>(null);
	// The first held render takes the live state: the one before it may have had an
	// editor open, which that very change closed.
	const drawnState = (isHeld ? heldStateRef.current : null) ?? state;
	useLayoutEffect(() => {
		heldStateRef.current = isHeld ? drawnState : null;
	});
	return drawnState;
};
