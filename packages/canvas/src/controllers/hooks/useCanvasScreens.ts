import { type RefObject, useCallback, useLayoutEffect, useRef } from "react";

import { useCanvasFocusScope } from "./useCanvasFocusScope";
import type { CanvasScreenHandle } from "../CanvasScreen";

type CanvasScreens = {
	/** For the element around every screen (ScreensContainer). */
	screensContainerRef: RefObject<HTMLDivElement | null>;
	/** For the screen of the main document, which stays mounted. */
	mainScreenRef: RefObject<CanvasScreenHandle | null>;
	/** For the screen of the opened canvas; empty while none is opened. */
	openedScreenRef: RefObject<CanvasScreenHandle | null>;
	/** The main document's screen; throws before it is mounted. */
	readMainScreen: () => CanvasScreenHandle;
	/** The screen in sight: the opened canvas's, or the main document's while none is opened. */
	readShownScreen: () => CanvasScreenHandle;
	/** Lets go of the gesture going on in any screen. */
	resetGestureState: () => void;
};

/**
 * The screens one `<Canvas>` lays over each other, that of the main document and
 * that of the canvas opened over it: the refs they attach to, which of them is in
 * sight, and what follows the change from one to the other, the keyboard focus
 * (useCanvasFocusScope) and the gesture the covered screen was in.
 *
 * @param openKey - `OpenedCanvas.openKey` of the canvas opened; null while none is
 * @param autoFocus - Focus the screen in sight on mount (Canvas prop)
 * @returns The refs and functions, each the same one at every render
 */
export const useCanvasScreens = (
	openKey: number | null,
	autoFocus: boolean,
): CanvasScreens => {
	const screensContainerRef = useRef<HTMLDivElement>(null);
	const mainScreenRef = useRef<CanvasScreenHandle>(null);
	const openedScreenRef = useRef<CanvasScreenHandle>(null);

	// Throws rather than answering null, so a reset or a handle never goes missing silently.
	const readMainScreen = useCallback((): CanvasScreenHandle => {
		if (mainScreenRef.current === null) {
			throw new Error("the canvas screen did not attach its handle");
		}
		return mainScreenRef.current;
	}, []);
	const readShownScreen = useCallback(
		() => openedScreenRef.current ?? readMainScreen(),
		[readMainScreen],
	);
	const resetGestureState = useCallback(() => {
		readMainScreen().resetGestureState();
		openedScreenRef.current?.resetGestureState();
	}, [readMainScreen]);

	// The press that opened a canvas belongs to the screen it covers now.
	useLayoutEffect(() => {
		if (openKey !== null) {
			readMainScreen().resetGestureState();
		}
	}, [openKey, readMainScreen]);

	const readShownRootElement = useCallback(
		() => readShownScreen().readRootElement(),
		[readShownScreen],
	);
	useCanvasFocusScope(screensContainerRef, readShownRootElement, autoFocus);

	return {
		screensContainerRef,
		mainScreenRef,
		openedScreenRef,
		readMainScreen,
		readShownScreen,
		resetGestureState,
	};
};
