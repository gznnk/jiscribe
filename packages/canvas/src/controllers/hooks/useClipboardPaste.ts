import { type Dispatch, type RefObject, useCallback, useRef } from "react";

import type { ObjectStateValidatorRegistry } from "../../states/registry/ObjectStateValidatorRegistry";
import {
	type ClipboardData,
	isClipboardData,
} from "../commands/selection/ClipboardData";
import type { CanvasAction } from "../reducer/CanvasActions";
import type { CanvasRegistries } from "../registries/CanvasRegistries";

/** The canvas's own objects in the clipboard text, or null for any other text. */
const parseClipboardObjects = (
	text: string,
	objectStateValidator: ObjectStateValidatorRegistry,
): ClipboardData | null => {
	try {
		const parsed: unknown = JSON.parse(text);
		return isClipboardData(parsed, objectStateValidator) ? parsed : null;
	} catch {
		return null;
	}
};

/**
 * Reads the OS clipboard and dispatches PASTE_CLIPBOARD with what it holds,
 * leaving what to paste to the reducer (handleClipboardPaste), which reads the
 * selection and the internal clipboard as they stand at dispatch.
 *
 * navigator.clipboard.readText() gives no ordering guarantee across concurrent
 * calls, so pastes fired in quick succession could dispatch out of invocation
 * order (issue #48). Each call is therefore enqueued onto pasteChain (FIFO): the
 * next read starts only after the previous paste has dispatched, pinning
 * dispatch order to invocation order without dropping any paste.
 *
 * Exported for unit tests; production code uses it via useClipboardPaste.
 */
export const enqueueClipboardPaste = (
	pasteChain: RefObject<Promise<void>>,
	dispatch: Dispatch<CanvasAction>,
	objectStateValidator: ObjectStateValidatorRegistry,
): Promise<void> => {
	const runPaste = async () => {
		let text: string | null = null;
		try {
			text = await navigator.clipboard.readText();
		} catch {
			// Denied or unavailable: the reducer falls back to the internal clipboard.
		}
		dispatch({
			type: "PASTE_CLIPBOARD",
			text,
			objects:
				text === null
					? null
					: parseClipboardObjects(text, objectStateValidator),
		});
	};
	// runPaste catches its own errors, but chain through rejections too so an
	// unexpected failure cannot wedge every later paste.
	const nextChain = pasteChain.current.then(runPaste, runPaste);
	pasteChain.current = nextChain;
	return nextChain;
};

/**
 * Custom hook that builds the paste handler.
 * The Ctrl+V / Cmd+V shortcut is defined by PasteCommand in the command
 * registry and wired to this handler via useKeyboardShortcuts' callbacks.
 *
 * It reads the OS clipboard and hands what it holds to the reducer, which falls
 * back to the internal clipboard when the read fails.
 * Concurrent invocations are serialized FIFO (see enqueueClipboardPaste).
 *
 * @param dispatch - Canvas reducer dispatch
 * @param registries - Passed in explicitly (not read via context) because Canvas
 *   is the provider of the registries context and so cannot consume it via a hook
 * @returns The paste handler callback (used by the keyboard shortcut and the context menu)
 */
export const useClipboardPaste = (
	dispatch: Dispatch<CanvasAction>,
	registries: CanvasRegistries,
): (() => Promise<void>) => {
	// Held in a ref so the FIFO guarantee survives handlePaste re-creation.
	const pasteChainRef = useRef<Promise<void>>(Promise.resolve());
	const { objectStateValidator } = registries;

	const handlePaste = useCallback(
		() => enqueueClipboardPaste(pasteChainRef, dispatch, objectStateValidator),
		[dispatch, objectStateValidator],
	);

	return handlePaste;
};
