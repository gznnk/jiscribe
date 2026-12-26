import type { ObjectDocValidatorRegistry } from "@jiscribe/doc";
import { type Dispatch, type RefObject, useCallback, useRef } from "react";

import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
import type { ObjectStateValidatorRegistry } from "../../states/registry/ObjectStateValidatorRegistry";
import {
	type ClipboardData,
	isClipboardData,
	normalizeClipboardEmbeddedDocs,
} from "../commands/selection/ClipboardData";
import type { CanvasAction } from "../reducer/CanvasActions";
import type {
	CanvasCapabilities,
	CanvasRegistries,
} from "../registries/CanvasRegistries";
import { createCanvasDocValidatorRegistry } from "../registries/createCanvasDocValidatorRegistry";

/**
 * Reads the OS clipboard (falling back to internalClipboard) and dispatches PASTE.
 *
 * navigator.clipboard.readText() gives no ordering guarantee across concurrent
 * calls, so pastes fired in quick succession could dispatch PASTE out of
 * invocation order (issue #48). Each call is therefore enqueued onto pasteChain
 * (FIFO): the next read starts only after the previous paste has dispatched,
 * pinning dispatch order to invocation order without dropping any paste.
 *
 * The OS clipboard is untrusted: a payload is taken only once isClipboardData
 * accepts it and every embedded canvas's document in it passes
 * normalizeClipboardEmbeddedDocs, whose normalized copy is what gets pasted.
 *
 * Exported for unit tests; production code uses it via useClipboardPaste.
 */
export const enqueueClipboardPaste = (
	pasteChain: RefObject<Promise<void>>,
	internalClipboard: ClipboardData | null,
	dispatch: Dispatch<CanvasAction>,
	objectStateValidator: ObjectStateValidatorRegistry,
	objectMapper: ObjectMapperRegistry,
	readDocValidatorRegistry: () => ObjectDocValidatorRegistry,
): Promise<void> => {
	const runPaste = async () => {
		let data = null;
		try {
			const text = await navigator.clipboard.readText();
			const parsed: unknown = JSON.parse(text);
			if (isClipboardData(parsed, objectStateValidator, objectMapper)) {
				data = normalizeClipboardEmbeddedDocs(parsed, readDocValidatorRegistry);
			}
		} catch {
			// clipboard read failure or parse error
		}
		data ??= internalClipboard;
		if (!data) {
			// Even when there is nothing to paste, close the menu if this came from a
			// menu click. PASTE is not dispatched, so without explicitly closing here
			// the menu would stay open.
			dispatch({ type: "CLOSE_CONTEXT_MENU" });
			return;
		}
		dispatch({ type: "PASTE", data });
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
 * It tries to read the OS clipboard and falls back to internalClipboard on failure.
 * Concurrent invocations are serialized FIFO (see enqueueClipboardPaste).
 *
 * @param internalClipboard - Fallback used when the OS clipboard cannot be read
 * @param dispatch - Canvas reducer dispatch
 * @param registries - Passed in explicitly (not read via context) because CanvasScreen
 *   renders the provider of the registries context and so cannot consume it via a hook
 * @param capabilities - The capability set `registries` was built from, read once:
 *   the types a pasted embedded canvas's document is checked against
 *   (createCanvasDocValidatorRegistry); undefined for the full built-in set
 * @returns The paste handler callback (used by the keyboard shortcut and the context menu)
 */
export const useClipboardPaste = (
	internalClipboard: ClipboardData | null,
	dispatch: Dispatch<CanvasAction>,
	registries: CanvasRegistries,
	capabilities: CanvasCapabilities | undefined,
): (() => Promise<void>) => {
	// Held in a ref so the FIFO guarantee survives handlePaste re-creation
	// (internalClipboard changes remake the callback, but the chain must span them).
	const pasteChainRef = useRef<Promise<void>>(Promise.resolve());
	const { objectStateValidator, objectMapper } = registries;
	// Built on the first paste holding an embedded canvas, then kept for the
	// canvas's lifetime, as the capability set is.
	const docValidatorRegistryRef = useRef<ObjectDocValidatorRegistry | null>(
		null,
	);
	const capabilitiesRef = useRef(capabilities);
	const readDocValidatorRegistry = useCallback(
		() =>
			(docValidatorRegistryRef.current ??= createCanvasDocValidatorRegistry(
				capabilitiesRef.current,
			)),
		[],
	);

	const handlePaste = useCallback(
		() =>
			enqueueClipboardPaste(
				pasteChainRef,
				internalClipboard,
				dispatch,
				objectStateValidator,
				objectMapper,
				readDocValidatorRegistry,
			),
		[
			dispatch,
			internalClipboard,
			objectStateValidator,
			objectMapper,
			readDocValidatorRegistry,
		],
	);

	return handlePaste;
};
