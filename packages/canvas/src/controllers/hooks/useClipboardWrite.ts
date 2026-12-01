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
	TEXT_PLAIN_MIME_TYPE,
} from "../commands/selection/PartClipboardFormat";

/** Copied parts, the internal clipboard's other half. */
type CopiedParts = Extract<InternalClipboard, { kind: "parts" }>;

/**
 * Whether this browser can be asked to write PART_CLIPBOARD_FORMAT. One without
 * ClipboardItem.supports (Chromium before 121) is asked anyway, and a refusal
 * then shows as `write` rejecting.
 */
const canWritePartFormat = (): boolean =>
	typeof ClipboardItem === "function" &&
	typeof navigator.clipboard.write === "function" &&
	(typeof ClipboardItem.supports !== "function" ||
		ClipboardItem.supports(PART_CLIPBOARD_FORMAT));

/**
 * Writes copied parts with `data` as their text/plain together with
 * PART_CLIPBOARD_FORMAT, so another screen can paste the data, and the copy's
 * id in PART_CLIPBOARD_ID_FORMAT. Resolves false,
 * having written nothing, when the browser does not take the format, the
 * payload does not serialize or is over PART_CLIPBOARD_MAX_BYTES, or the write
 * is refused.
 */
const writeTextWithParts = async (clipboard: CopiedParts): Promise<boolean> => {
	if (!canWritePartFormat()) {
		return false;
	}
	const { objectType, partKind, content, copyId } = clipboard;
	// Inside the try: a `data` breaking the JSON contract throws in serializing.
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
		if (payloadBlob.size > PART_CLIPBOARD_MAX_BYTES) {
			return false;
		}
		await navigator.clipboard.write([
			new ClipboardItem({
				[TEXT_PLAIN_MIME_TYPE]: new Blob([content.text], {
					type: TEXT_PLAIN_MIME_TYPE,
				}),
				[PART_CLIPBOARD_FORMAT]: payloadBlob,
				[PART_CLIPBOARD_ID_FORMAT]: new Blob([copyId], {
					type: PART_CLIPBOARD_ID_MIME_TYPE,
				}),
			}),
		]);
		return true;
	} catch {
		return false;
	}
};

/**
 * Writes the internal clipboard to the OS clipboard: copied objects as their
 * JSON; copied parts as the text their kind's `copy` gave, with the copy's
 * `data` in PART_CLIPBOARD_FORMAT beside it where the browser takes it.
 * Only a failed text write is notified. Once `isStale` answers true (a later
 * copy has started writing), a refused format write falls back to nothing, so
 * it cannot overwrite the later copy.
 *
 * Exported for unit tests; production code uses it via useClipboardWrite.
 *
 * @param internalClipboard - The value to write
 * @param notifyError - Error-toast notifier, called when the text cannot be written
 * @param isStale - Asked after a refused format write; true drops the text fallback, and with it the notification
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
	if (internalClipboard.content.data !== undefined) {
		if (await writeTextWithParts(internalClipboard)) {
			return;
		}
		if (isStale()) {
			return;
		}
	}
	await navigator.clipboard
		.writeText(internalClipboard.content.text)
		.catch(() => {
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
