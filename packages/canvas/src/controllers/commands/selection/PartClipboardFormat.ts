import { isObject, isString } from "@jiscribe/basic-validators";

import { normalizeLineEndings } from "../../utils/normalizeLineEndings";

/**
 * The key copied parts are written under in a ClipboardItem: a Web custom
 * format (Async Clipboard API), which applications reading only the standard
 * formats leave alone. A read lists the item's type under the same key.
 */
export const PART_CLIPBOARD_FORMAT =
	"web application/x-jiscribe-part-clipboard+json";

/** The `type` of the Blob written under PART_CLIPBOARD_FORMAT, without the `web ` prefix. */
export const PART_CLIPBOARD_MIME_TYPE =
	"application/x-jiscribe-part-clipboard+json";

/**
 * The key of the copy's id (InternalClipboard's `copyId`), written into every
 * ClipboardItem of copied parts that takes jiscribe's formats, beside
 * PART_CLIPBOARD_FORMAT or not (a copy with `html` and no `data`): a paste on
 * the screen that made the copy finds it there and leaves both the payload and
 * the text/html unread, the copy being in memory.
 */
export const PART_CLIPBOARD_ID_FORMAT =
	"web application/x-jiscribe-part-clipboard-id";

/** The `type` of the Blob written under PART_CLIPBOARD_ID_FORMAT, without the `web ` prefix. */
export const PART_CLIPBOARD_ID_MIME_TYPE =
	"application/x-jiscribe-part-clipboard-id";

/** The most bytes of PART_CLIPBOARD_ID_FORMAT read: a copy id is a UUID (36 bytes). */
export const PART_CLIPBOARD_ID_MAX_BYTES = 64;

/** The type, as a ClipboardItem key and a Blob type, of the text every application reads. */
export const TEXT_PLAIN_MIME_TYPE = "text/plain";

/** The type, as a ClipboardItem key and a Blob type, of the styled markup spreadsheets read and write. */
export const TEXT_HTML_MIME_TYPE = "text/html";

/**
 * The most UTF-8 bytes of payload written or read in PART_CLIPBOARD_FORMAT,
 * 16 MB: room for a table of 20,000 cells with their formatting. A larger copy
 * keeps its formatting on the screen it was made on only. The same bound holds
 * for text/html, written or read: a larger one is left off or unread.
 */
export const PART_CLIPBOARD_MAX_BYTES = 16 * 1024 * 1024;

/**
 * Parts a part kind's `copy` gave, as they travel in PART_CLIPBOARD_FORMAT
 * between screens (another tab, window or host).
 */
export type ClipboardParts = {
	/** The type of the object the parts were copied from. */
	objectType: string;
	/** The part kind that copied them. */
	partKind: string;
	/** The text the copy wrote, the same as the item's text/plain but for line endings. */
	text: string;
	/** The copy's `data` as it came out of JSON.parse; its shape is the receiving kind's to validate. */
	data: unknown;
};

/** The JSON written in PART_CLIPBOARD_FORMAT. */
type PartClipboardPayload = ClipboardParts & { version: 1 };

/**
 * The JSON to write in PART_CLIPBOARD_FORMAT for copied parts.
 *
 * @param parts - What the copy gave; `data` must survive JSON (ObjectPartClipboardContent.data)
 */
export const serializeClipboardParts = (parts: ClipboardParts): string => {
	const payload: PartClipboardPayload = { version: 1, ...parts };
	return JSON.stringify(payload);
};

const isPartClipboardPayload = (
	value: unknown,
): value is PartClipboardPayload =>
	isObject(value) &&
	value.version === 1 &&
	isString(value.objectType) &&
	isString(value.partKind) &&
	isString(value.text) &&
	"data" in value;

/**
 * The parts PART_CLIPBOARD_FORMAT carries, read as untrusted input from any
 * application: null for JSON that does not parse or is not a version 1
 * payload, and for a payload whose text is not the item's text/plain (another
 * application rewrote the text and left the payload behind). `data` is not
 * looked into.
 *
 * @param json - The format's content, already checked against PART_CLIPBOARD_MAX_BYTES
 * @param plainText - The same item's text/plain, `""` when it has none; compared after normalizeLineEndings on both sides
 * @returns The payload without its version, its text as the copy wrote it
 */
export const parseClipboardParts = (
	json: string,
	plainText: string,
): ClipboardParts | null => {
	let parsed: unknown;
	try {
		parsed = JSON.parse(json);
	} catch {
		return null;
	}
	if (
		!isPartClipboardPayload(parsed) ||
		normalizeLineEndings(parsed.text) !== normalizeLineEndings(plainText)
	) {
		return null;
	}
	return {
		objectType: parsed.objectType,
		partKind: parsed.partKind,
		text: parsed.text,
		data: parsed.data,
	};
};
