import { type Dispatch, type RefObject, useEffect, useRef } from "react";
import { flushSync } from "react-dom";

import type { CanvasControllerState } from "../CanvasTypes";
import type { CanvasAction } from "../reducer/CanvasActions";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import { isButtonEnterPress } from "./utils/isButtonEnterPress";
import { isEditableFieldTarget } from "./utils/isEditableFieldTarget";
import { isNoticeDetailsTarget } from "./utils/isNoticeDetailsTarget";
import { isPreviewing } from "../utils/uiState/previewState";

export type UseKeyboardShortcutsParams = {
	/**
	 * Focusable canvas root element (tabIndex-ed) the keydown listener is scoped to.
	 * Scoping to the container instead of `document` means only the focused Canvas
	 * handles shortcuts, so multiple Canvases on one page never double-execute.
	 */
	containerRef: RefObject<HTMLElement | null>;
	canvasState: CanvasControllerState;
	/** Canvas reducer dispatch (sends executable commands as COMMAND actions). */
	dispatch: Dispatch<CanvasAction>;
	/**
	 * Commands executed via callback instead of dispatch, keyed by command id.
	 * A matched command with an entry here is delegated without checking
	 * canExecute (availability is decided by the callback owner — e.g. undo/redo
	 * by an external host such as VSCode, paste by the async clipboard read).
	 * In preview or while a press is held (`isPressHeld`) a non-view one is not
	 * called; its key is swallowed instead.
	 */
	callbacks?: Partial<Record<string, () => void>>;
	/**
	 * Dispatches the gestures of pointer events still waiting for the recognizer's
	 * next frame (useGestureRecognizer's processPendingGestures). Run before a key the
	 * canvas claims, so a key pressed in the frame that ended a drag is decided
	 * against the state after that drag, not refused as if it were still under way.
	 * Escape runs it every time, claimed or not: whether it cancels a marquee
	 * (CANCEL_DRAG) depends on a dragStart that may still be pending.
	 */
	processPendingGestures: () => void;
	/**
	 * Passed in explicitly (not read via context) because CanvasScreen renders the
	 * provider of the registries context and so cannot consume it via a hook.
	 */
	registries: CanvasRegistries;
};

/**
 * Custom hook that handles keyboard shortcuts.
 */
export const useKeyboardShortcuts = ({
	containerRef,
	canvasState,
	dispatch,
	callbacks,
	processPendingGestures,
	registries,
}: UseKeyboardShortcutsParams): void => {
	const commandRegistry = registries.command;

	const canvasStateRef = useRef(canvasState);
	canvasStateRef.current = canvasState;

	// Held in a ref so an inline callbacks object does not re-register the listener
	// every render (same pattern as canvasStateRef).
	const callbacksRef = useRef(callbacks);
	callbacksRef.current = callbacks;

	useEffect(() => {
		const container = containerRef.current;
		if (!container) {
			return;
		}

		const handleKeyDown = (event: KeyboardEvent) => {
			// Left alone where the keystroke belongs to what holds the focus.
			if (
				isEditableFieldTarget(event.target) ||
				isNoticeDetailsTarget(event.target) ||
				isButtonEnterPress(event)
			) {
				return;
			}

			// Escape mid-marquee cancels the drag (CANCEL_DRAG) instead of reaching
			// the commands, which a drag refuses. The modifiers are deliberately not
			// matched the way a command binding is (CommandUtils): an additive
			// marquee is dragged with Ctrl / Meta / Shift held, and Escape has to
			// cancel it all the same. Any other drag falls through unchanged.
			let hasProcessedPendingGestures = false;
			if (event.key === "Escape" && !event.isComposing) {
				// Drained first, as for a command (see processPendingGestures): an
				// Escape in the frame that started or ended the marquee is decided
				// against the state after it.
				flushSync(() => {
					processPendingGestures();
				});
				hasProcessedPendingGestures = true;
				if (canvasStateRef.current.drag?.kind === "marquee") {
					event.preventDefault();
					event.stopPropagation();
					dispatch({ type: "CANCEL_DRAG" });
					return;
				}
			}

			// A binding may be claimed by several commands that are available in
			// different contexts, so the keystroke is offered to each in turn —
			// plugin-contributed ones ahead of the built-ins
			// (CommandRegistry.findAllByShortcut) — instead of stopping at the first.
			const matched = commandRegistry.findAllByShortcut(event);
			if (matched.length === 0) {
				return;
			}

			// flushSync commits the drained gestures before canExecute below reads
			// canvasStateRef, which only a render refreshes.
			if (!hasProcessedPendingGestures) {
				flushSync(() => {
					processPendingGestures();
				});
			}

			// The first command that takes the key wins: a callback-executed one
			// (undo/redo when externally owned, paste) takes it without checking
			// canExecute (see callbacks JSDoc), any other only when it can execute.
			// Checked in that one order so a contributed command sharing paste's key
			// still claims it while its canExecute is true.
			//
			// In preview only a view command runs. Any other still claims the key
			// it would take while editing and swallows it without running, so
			// Ctrl+A does not select the page's text nor Ctrl+Z reach the browser;
			// a view command sharing the key runs ahead of it.
			//
			// A held press refuses the same commands (`isPressHeld`, read after the
			// drain above), so a shortcut cannot change what the press is about to
			// drag before the drag threshold opens a drag, which refuses them in its
			// own right. Only the keys this hook takes are gated: the text editor's
			// own keys (useTextEditSession), the history handle, commands a host runs
			// and toolbar or menu clicks are not.
			const callbacks = callbacksRef.current;
			const isPreviewingNow = isPreviewing(canvasStateRef.current);
			const isPressHeldNow = canvasStateRef.current.isPressHeld;
			let isSwallowed = false;
			for (const command of matched) {
				const callback = callbacks?.[command.id];
				const isClaimed =
					callback !== undefined ||
					command.canExecute(canvasStateRef.current, registries);
				if (!isClaimed) {
					continue;
				}
				if (
					(isPreviewingNow || isPressHeldNow) &&
					command.category !== "view"
				) {
					isSwallowed = true;
					continue;
				}
				event.preventDefault();
				event.stopPropagation();
				if (callback) {
					callback();
				} else {
					dispatch({ type: "COMMAND", commandId: command.id });
				}
				return;
			}
			if (isSwallowed) {
				event.preventDefault();
				event.stopPropagation();
				return;
			}
			// A binding no matching command can execute right now is left to the
			// browser, so Tab keeps moving focus (and arrows keep scrolling) while
			// every command claiming it is unavailable.
		};

		// Scoped to the container: keydown reaches here only while focus is inside
		// this Canvas (the root is focusable via tabIndex).
		container.addEventListener("keydown", handleKeyDown);
		return () => {
			container.removeEventListener("keydown", handleKeyDown);
		};
	}, [
		containerRef,
		dispatch,
		processPendingGestures,
		commandRegistry,
		registries,
	]);
};
