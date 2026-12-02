import { useEffect } from "react";

import type { NotifyError } from "./useErrorNotification";
import type { InternalClipboard } from "../commands/selection/InternalClipboard";
import {
	PART_CLIPBOARD_FORMAT,
	PART_CLIPBOARD_ID_FORMAT,
	PART_CLIPBOARD_ID_MIME_TYPE,
	PART_CLIPBOARD_MAX_BYTES,
	PART_CLIPBOARD_MIME_TYPE,
	serializeClipboardParts,
	TEXT_HTML_MIME_TYPE,
	TEXT_PLAIN_MIME_TYPE,
} from "../commands/selection/PartClipboardFormat";

/** Copied parts, the internal clipboard's other half. */
type CopiedParts = Extract<InternalClipboard, { kind: "parts" }>;

/** Whether this browser can write a ClipboardItem at all. */
const canWriteItems = (): boolean =>
	typeof ClipboardItem === "function" &&
	typeof navigator.clipboard.write === "function";

/**
 * Whether this browser can be asked to write the formats of jiscribe's own. One
 * without ClipboardItem.supports (Chromium before 121) is asked anyway, and a
 * refusal then shows as `write` rejecting.
 */
const canWriteCustomFormats = (formats: readonly string[]): boolean =>
	canWriteItems() &&
	(typeof ClipboardItem.supports !== "function" ||
		formats.every((format) => ClipboardItem.supports(format)));

/** Writes one ClipboardItem of `blobs`, keyed by format; false when the write is refused. */
const writeItem = async (blobs: Record<string, Blob>): Promise<boolean> => {
	try {
		await navigator.clipboard.write([new ClipboardItem(blobs)]);
		return true;
	} catch {
		return false;
	}
};

/**
 * The copy's `data` as the PART_CLIPBOARD_FORMAT Blob, or null when it has
 * none, it does not serialize (a `data` breaking the JSON contract throws) or
 * it is over PART_CLIPBOARD_MAX_BYTES.
 */
const createPayloadBlob = ({
	objectType,
	partKind,
	content,
}: CopiedParts): Blob | null => {
	if (content.data === undefined) {
		return null;
	}
	try {
		const payloadBlob = new Blob(
			[
				serializeClipboardParts({
					objectType,
					partKind,
					text: content.text,
					data: content.data,
				}),
			],
			{ type: PART_CLIPBOARD_MIME_TYPE },
		);
		return payloadBlob.size > PART_CLIPBOARD_MAX_BYTES ? null : payloadBlob;
	} catch {
		return null;
	}
};

/** The copy's `html` as the text/html Blob, or null when it has none or it is over PART_CLIPBOARD_MAX_BYTES. */
const createHtmlBlob = ({ content }: CopiedParts): Blob | null => {
	if (content.html === undefined) {
		return null;
	}
	const htmlBlob = new Blob([content.html], { type: TEXT_HTML_MIME_TYPE });
	return htmlBlob.size > PART_CLIPBOARD_MAX_BYTES ? null : htmlBlob;
};

/**
 * Writes copied parts with `data` or `html` as one ClipboardItem, falling from
 * the fullest to the plainest the browser takes: their text/plain and
 * text/html together with the `data` in PART_CLIPBOARD_FORMAT, so another
 * screen can paste it, and the copy's id in PART_CLIPBOARD_ID_FORMAT, so this
 * screen leaves the clipboard's text/html unread; failing that, the text/plain
 * and text/html alone. The `data` is serialized only for a browser asked to
 * take jiscribe's formats. Resolves false, having written nothing, when the
 * copy has neither a `data` it can write nor an `html` within
 * PART_CLIPBOARD_MAX_BYTES, or no write is taken, and as soon as `isStale`
 * answers true after a refused write.
 */
const writeTextWithParts = async (
	clipboard: CopiedParts,
	isStale: () => boolean,
): Promise<boolean> => {
	const writesCustomFormats = canWriteCustomFormats(
		clipboard.content.data === undefined
			? [PART_CLIPBOARD_ID_FORMAT]
			: [PART_CLIPBOARD_ID_FORMAT, PART_CLIPBOARD_FORMAT],
	);
	const payloadBlob = writesCustomFormats ? createPayloadBlob(clipboard) : null;
	const htmlBlob = createHtmlBlob(clipboard);
	if (payloadBlob === null && htmlBlob === null) {
		return false;
	}
	const standardBlobs: Record<string, Blob> = {
		[TEXT_PLAIN_MIME_TYPE]: new Blob([clipboard.content.text], {
			type: TEXT_PLAIN_MIME_TYPE,
		}),
	};
	if (htmlBlob !== null) {
		standardBlobs[TEXT_HTML_MIME_TYPE] = htmlBlob;
	}
	if (writesCustomFormats) {
		const customBlobs: Record<string, Blob> = {
			[PART_CLIPBOARD_ID_FORMAT]: new Blob([clipboard.copyId], {
				type: PART_CLIPBOARD_ID_MIME_TYPE,
			}),
		};
		if (payloadBlob !== null) {
			customBlobs[PART_CLIPBOARD_FORMAT] = payloadBlob;
		}
		if (await writeItem({ ...standardBlobs, ...customBlobs })) {
			return true;
		}
		if (isStale()) {
			return false;
		}
	}
	if (htmlBlob === null || !canWriteItems()) {
		return false;
	}
	return writeItem(standardBlobs);
};

/**
 * Writes the internal clipboard to the OS clipboard: copied objects as their
 * JSON; copied parts as the text their kind's `copy` gave, with its `html` as
 * text/html and its `data` in PART_CLIPBOARD_FORMAT beside it where the browser
 * takes them (writeTextWithParts), else the text alone.
 * Only a failed text write is notified. Once `isStale` answers true (a later
 * copy has started writing), a refused ClipboardItem write falls back to
 * nothing, so it cannot overwrite the later copy.
 *
 * Exported for unit tests; production code uses it via useClipboardWrite.
 *
 * @param internalClipboard - The value to write
 * @param notifyError - Error-toast notifier, called when the text cannot be written
 * @param isStale - Asked after a refused ClipboardItem write; true drops every later fallback, and with it the notification
 */
export const writeInternalClipboard = async (
	internalClipboard: InternalClipboard,
	notifyError: NotifyError,
	isStale: () => boolean,
): Promise<void> => {
	if (internalClipboard.kind === "objects") {
		await navigator.clipboard
			.writeText(JSON.stringify(internalClipboard.data))
			.catch(() => {
				notifyError("clipboardWriteError");
			});
		return;
	}
	const { content } = internalClipboard;
	if (content.data !== undefined || content.html !== undefined) {
		if (await writeTextWithParts(internalClipboard, isStale)) {
			return;
		}
		if (isStale()) {
			return;
		}
	}
	await navigator.clipboard.writeText(content.text).catch(() => {
		notifyError("clipboardWriteError");
	});
};

/**
 * Custom hook that writes changes to the internal clipboard (Copy / Cut) to the
 * OS clipboard (writeInternalClipboard).
 *
 * Keeping this side effect outside Command.execute preserves the pure-function contract of commands.
 *
 * @param internalClipboard - current value of the Canvas internal clipboard; a new value is written once, null writes nothing
 * @param notifyError - error-toast notifier, called on each failure to write the text
 */
export const useClipboardWrite = (
	internalClipboard: InternalClipboard | null,
	notifyError: NotifyError,
): void => {
	useEffect(() => {
		if (!internalClipboard) {
			return;
		}
		let stale = false;
		void writeInternalClipboard(internalClipboard, notifyError, () => stale);
		return () => {
			stale = true;
		};
	}, [internalClipboard, notifyError]);
};
