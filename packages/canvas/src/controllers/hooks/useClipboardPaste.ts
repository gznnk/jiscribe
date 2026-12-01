import { type Dispatch, type RefObject, useCallback, useRef } from "react";

import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import type { ObjectStateValidatorRegistry } from "../../states/registry/ObjectStateValidatorRegistry";
import {
	type ClipboardData,
	isClipboardData,
} from "../commands/selection/ClipboardData";
import type { InternalClipboard } from "../commands/selection/InternalClipboard";
import {
	PART_CLIPBOARD_FORMAT,
	PART_CLIPBOARD_ID_FORMAT,
	PART_CLIPBOARD_ID_MAX_BYTES,
	PART_CLIPBOARD_MAX_BYTES,
	TEXT_PLAIN_MIME_TYPE,
} from "../commands/selection/PartClipboardFormat";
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

/** What a paste read off the OS clipboard. */
type ClipboardRead = {
	/** The text/plain, `""` for none; null when the clipboard could not be read. */
	text: string | null;
	/** The PART_CLIPBOARD_FORMAT payload as read (PasteClipboardAction.partsJson). */
	partsJson: string | null;
};

const UNREADABLE: ClipboardRead = { text: null, partsJson: null };

/** An item's content in `format`, or null when it has none, it is over `maxBytes` (left unread) or it fails to read. */
const readItemFormat = async (
	item: ClipboardItem,
	format: string,
	maxBytes: number,
): Promise<string | null> => {
	if (!item.types.includes(format)) {
		return null;
	}
	try {
		const blob = await item.getType(format);
		return blob.size > maxBytes ? null : await blob.text();
	} catch {
		return null;
	}
};

/**
 * The item's PART_CLIPBOARD_FORMAT payload, left unread when the item's copy id
 * is `internalCopyId`: the copy is then the one in memory.
 */
const readItemPartsJson = async (
	item: ClipboardItem,
	internalCopyId: string | null,
): Promise<string | null> => {
	if (internalCopyId !== null) {
		const copyId = await readItemFormat(
			item,
			PART_CLIPBOARD_ID_FORMAT,
			PART_CLIPBOARD_ID_MAX_BYTES,
		);
		if (copyId === internalCopyId) {
			return null;
		}
	}
	return readItemFormat(item, PART_CLIPBOARD_FORMAT, PART_CLIPBOARD_MAX_BYTES);
};

/**
 * Reads the OS clipboard: through `read` where the browser has it, taking the
 * first item with text/plain or PART_CLIPBOARD_FORMAT, else through
 * `readText`. A refused `read` is not followed by `readText`, which would ask
 * the user a second time in browsers that confirm each read. A text/plain that
 * fails to read makes the clipboard unreadable.
 */
const readClipboard = async (
	internalCopyId: string | null,
): Promise<ClipboardRead> => {
	if (typeof navigator.clipboard.read !== "function") {
		try {
			return { text: await navigator.clipboard.readText(), partsJson: null };
		} catch {
			return UNREADABLE;
		}
	}
	let items: ClipboardItems;
	try {
		items = await navigator.clipboard.read();
	} catch {
		return UNREADABLE;
	}
	const item = items.find(
		(candidate) =>
			candidate.types.includes(TEXT_PLAIN_MIME_TYPE) ||
			candidate.types.includes(PART_CLIPBOARD_FORMAT),
	);
	if (item === undefined) {
		return { text: "", partsJson: null };
	}
	let text = "";
	if (item.types.includes(TEXT_PLAIN_MIME_TYPE)) {
		try {
			text = await (await item.getType(TEXT_PLAIN_MIME_TYPE)).text();
		} catch {
			return UNREADABLE;
		}
	}
	return { text, partsJson: await readItemPartsJson(item, internalCopyId) };
};

/**
 * Reads the OS clipboard and dispatches PASTE_CLIPBOARD with what it holds,
 * leaving what to paste to the reducer (handleClipboardPaste), which reads the
 * selection and the internal clipboard as they stand at dispatch.
 *
 * The clipboard reads give no ordering guarantee across concurrent calls, so
 * pastes fired in quick succession could dispatch out of invocation order
 * (issue #48). Each call is therefore enqueued onto pasteChain (FIFO): the
 * next read starts only after the previous paste has dispatched, pinning
 * dispatch order to invocation order without dropping any paste.
 *
 * Exported for unit tests; production code uses it via useClipboardPaste.
 *
 * @param readInternalCopyId - The `copyId` of the copied parts on the internal clipboard as it stands when the read starts, null for none
 */
export const enqueueClipboardPaste = (
	pasteChain: RefObject<Promise<void>>,
	dispatch: Dispatch<CanvasAction>,
	objectStateValidator: ObjectStateValidatorRegistry,
	readInternalCopyId: () => string | null,
): Promise<void> => {
	const runPaste = async () => {
		// Unreadable gives a null text: the reducer falls back to the internal clipboard.
		const { text, partsJson } = await readClipboard(readInternalCopyId());
		dispatch({
			type: "PASTE_CLIPBOARD",
			text,
			objects:
				text === null
					? null
					: parseClipboardObjects(text, objectStateValidator),
			partsJson,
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
 * @param internalClipboard - The Canvas internal clipboard; a paste reads the OS clipboard's copied parts only when they are not its copy
 * @param registries - Passed in explicitly (not read via context) because Canvas
 *   is the provider of the registries context and so cannot consume it via a hook
 * @returns The paste handler callback (used by the keyboard shortcut and the context menu)
 */
export const useClipboardPaste = (
	dispatch: Dispatch<CanvasAction>,
	internalClipboard: InternalClipboard | null,
	registries: CanvasRegistries,
): (() => Promise<void>) => {
	// Held in a ref so the FIFO guarantee survives handlePaste re-creation.
	const pasteChainRef = useRef<Promise<void>>(Promise.resolve());
	const internalClipboardRef = useLatestRef(internalClipboard);
	const { objectStateValidator } = registries;

	const handlePaste = useCallback(
		() =>
			enqueueClipboardPaste(
				pasteChainRef,
				dispatch,
				objectStateValidator,
				() =>
					internalClipboardRef.current?.kind === "parts"
						? internalClipboardRef.current.copyId
						: null,
			),
		[dispatch, objectStateValidator, internalClipboardRef],
	);

	return handlePaste;
};
