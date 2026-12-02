import { type Dispatch, type RefObject, useCallback, useRef } from "react";

import { useLatestRef } from "../../foundation/hooks/useLatestRef";
import type { ObjectPartKindRegistry } from "../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import type { ObjectMapperRegistry } from "../../states/registry/ObjectMapperRegistry";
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
	TEXT_HTML_MIME_TYPE,
	TEXT_PLAIN_MIME_TYPE,
} from "../commands/selection/PartClipboardFormat";
import type { CanvasAction } from "../reducer/CanvasActions";
import type { CanvasRegistries } from "../registries/CanvasRegistries";
import type { CanvasSelection } from "../selection/CanvasSelection";

/** The canvas's own objects in the clipboard text, or null for any other text. */
const parseClipboardObjects = (
	text: string,
	objectStateValidator: ObjectStateValidatorRegistry,
	objectMapper: ObjectMapperRegistry,
): ClipboardData | null => {
	try {
		const parsed: unknown = JSON.parse(text);
		return isClipboardData(parsed, objectStateValidator, objectMapper)
			? parsed
			: null;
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
	/** The text/html as read (PasteClipboardAction.html). */
	html: string | null;
};

const UNREADABLE: ClipboardRead = { text: null, partsJson: null, html: null };

/**
 * `navigator.clipboard` with the option Chromium's `read` takes and the DOM
 * typings leave out: `unsanitized` lists the types to hand over as the
 * clipboard holds them, the `<style>` a spreadsheet writes included. A browser
 * that does not know the option ignores it.
 */
type ClipboardReadWithOptions = {
	read(options?: { unsanitized?: string[] }): Promise<ClipboardItems>;
};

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
 * The item's PART_CLIPBOARD_FORMAT payload and text/html, both left unread
 * when the item's copy id is `internalCopyId`: the copy is then the one in
 * memory, which holds both. The text/html is left unread too when `readsHtml`
 * is false.
 */
const readItemParts = async (
	item: ClipboardItem,
	internalCopyId: string | null,
	readsHtml: boolean,
): Promise<Pick<ClipboardRead, "partsJson" | "html">> => {
	if (internalCopyId !== null) {
		const copyId = await readItemFormat(
			item,
			PART_CLIPBOARD_ID_FORMAT,
			PART_CLIPBOARD_ID_MAX_BYTES,
		);
		if (copyId === internalCopyId) {
			return { partsJson: null, html: null };
		}
	}
	return {
		partsJson: await readItemFormat(
			item,
			PART_CLIPBOARD_FORMAT,
			PART_CLIPBOARD_MAX_BYTES,
		),
		html: readsHtml
			? await readItemFormat(
					item,
					TEXT_HTML_MIME_TYPE,
					PART_CLIPBOARD_MAX_BYTES,
				)
			: null,
	};
};

/** The types an item is read for: one holding none of them is passed over. */
const READ_TYPES = [
	TEXT_PLAIN_MIME_TYPE,
	PART_CLIPBOARD_FORMAT,
	TEXT_HTML_MIME_TYPE,
];

/**
 * Reads the OS clipboard: through `read` where the browser has it, asking for
 * the text/html unsanitized and taking the first item with text/plain,
 * PART_CLIPBOARD_FORMAT or text/html, else through `readText`. A refused `read`
 * is not followed by `readText`, nor by a `read` without the option, either of
 * which would ask the user a second time in browsers that confirm each read. A
 * text/plain that fails to read makes the clipboard unreadable. The text/html
 * is read only when `readsHtml` is true.
 */
const readClipboard = async (
	internalCopyId: string | null,
	readsHtml: boolean,
): Promise<ClipboardRead> => {
	if (typeof navigator.clipboard.read !== "function") {
		try {
			return {
				text: await navigator.clipboard.readText(),
				partsJson: null,
				html: null,
			};
		} catch {
			return UNREADABLE;
		}
	}
	const clipboard: ClipboardReadWithOptions = navigator.clipboard;
	let items: ClipboardItems;
	try {
		items = await clipboard.read({ unsanitized: [TEXT_HTML_MIME_TYPE] });
	} catch {
		return UNREADABLE;
	}
	const item = items.find((candidate) =>
		READ_TYPES.some((type) => candidate.types.includes(type)),
	);
	if (item === undefined) {
		return { text: "", partsJson: null, html: null };
	}
	let text = "";
	if (item.types.includes(TEXT_PLAIN_MIME_TYPE)) {
		try {
			text = await (await item.getType(TEXT_PLAIN_MIME_TYPE)).text();
		} catch {
			return UNREADABLE;
		}
	}
	return {
		text,
		...(await readItemParts(item, internalCopyId, readsHtml)),
	};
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
 * @param readsHtml - Asked when the read starts; false leaves the clipboard's text/html unread (PASTE_CLIPBOARD's `html` null), nothing picked being able to use it (isPartPastePicked)
 */
export const enqueueClipboardPaste = (
	pasteChain: RefObject<Promise<void>>,
	dispatch: Dispatch<CanvasAction>,
	objectStateValidator: ObjectStateValidatorRegistry,
	objectMapper: ObjectMapperRegistry,
	readInternalCopyId: () => string | null,
	readsHtml: () => boolean,
): Promise<void> => {
	const runPaste = async () => {
		// Unreadable gives a null text: the reducer falls back to the internal clipboard.
		const { text, partsJson, html } = await readClipboard(
			readInternalCopyId(),
			readsHtml(),
		);
		dispatch({
			type: "PASTE_CLIPBOARD",
			text,
			objects:
				text === null
					? null
					: parseClipboardObjects(text, objectStateValidator, objectMapper),
			partsJson,
			html,
		});
	};
	// runPaste catches its own errors, but chain through rejections too so an
	// unexpected failure cannot wedge every later paste.
	const nextChain = pasteChain.current.then(runPaste, runPaste);
	pasteChain.current = nextChain;
	return nextChain;
};

/**
 * Whether the selection picks parts, inside its sole object, of a kind
 * declaring `paste` — the one paste that can use the clipboard's text/html.
 * Cheap enough to ask on every paste: it looks the kind up and checks nothing
 * of the picked ids (readPickedParts does, at dispatch).
 *
 * @param selection - The selection as it stands when the paste starts
 * @param objects - The canvas objects, read for the selected object's type
 * @param objectPartKind - The registry the kind is looked up in
 * @returns False with nothing picked below an object, and for a kind its type does not declare or that declares no `paste`
 */
export const isPartPastePicked = (
	selection: CanvasSelection,
	objects: Readonly<Record<string, ObjectState>>,
	objectPartKind: ObjectPartKindRegistry,
): boolean => {
	if (selection.part === null) {
		return false;
	}
	const object = objects[selection.objectIds[0]];
	return (
		object !== undefined &&
		objectPartKind.get(object.type, selection.part.kind)?.paste !== undefined
	);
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
 * @param internalClipboard - The Canvas internal clipboard; a paste reads the OS clipboard's copied parts and text/html only when they are not its copy
 * @param registries - Passed in explicitly (not read via context) because Canvas
 *   is the provider of the registries context and so cannot consume it via a hook
 * @param selection - The current selection; a paste reads the OS clipboard's text/html only while it picks parts a kind can paste into (isPartPastePicked)
 * @param objects - The canvas objects, read with `selection`
 * @returns The paste handler callback (used by the keyboard shortcut and the context menu)
 */
export const useClipboardPaste = (
	dispatch: Dispatch<CanvasAction>,
	internalClipboard: InternalClipboard | null,
	registries: CanvasRegistries,
	selection: CanvasSelection,
	objects: Readonly<Record<string, ObjectState>>,
): (() => Promise<void>) => {
	// Held in a ref so the FIFO guarantee survives handlePaste re-creation.
	const pasteChainRef = useRef<Promise<void>>(Promise.resolve());
	const internalClipboardRef = useLatestRef(internalClipboard);
	const selectionRef = useLatestRef(selection);
	const objectsRef = useLatestRef(objects);
	const { objectStateValidator, objectMapper, objectPartKind } = registries;

	const handlePaste = useCallback(
		() =>
			enqueueClipboardPaste(
				pasteChainRef,
				dispatch,
				objectStateValidator,
				objectMapper,
				() =>
					internalClipboardRef.current?.kind === "parts"
						? internalClipboardRef.current.copyId
						: null,
				() =>
					isPartPastePicked(
						selectionRef.current,
						objectsRef.current,
						objectPartKind,
					),
			),
		[
			dispatch,
			objectStateValidator,
			objectMapper,
			objectPartKind,
			internalClipboardRef,
			selectionRef,
			objectsRef,
		],
	);

	return handlePaste;
};
