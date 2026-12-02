import type { ClipboardData } from "./ClipboardData";
import type { ObjectPartClipboardContent } from "../../../rendering/objects/registry/ObjectPartClipboardTypes";

/**
 * What the last Copy or Cut put on the canvas's own clipboard: objects, or what
 * a part kind's `copy` gave back for the parts picked inside one object. The OS
 * clipboard is written from it (useClipboardWrite), and a paste reads it back
 * (handleClipboardPaste).
 */
export type InternalClipboard =
	| {
			kind: "objects";
			/** The copied objects, the payload the OS clipboard is written as JSON. */
			data: ClipboardData;
	  }
	| {
			kind: "parts";
			/** The type of the object the parts were copied from; a paste hands `content.data` only to the same type. */
			objectType: string;
			/** The part kind that copied them, handed to the paste as `sourcePartKind`. */
			partKind: string;
			/** The kind's answer; its `text` goes to the OS clipboard, with `html` beside it as text/html and `data` in PART_CLIPBOARD_FORMAT where the browser takes them (useClipboardWrite). */
			content: ObjectPartClipboardContent;
			/**
			 * A random id of this copy, written (PART_CLIPBOARD_ID_FORMAT) into
			 * every ClipboardItem of it that takes jiscribe's formats, with `data`
			 * or without, so a paste on this screen can tell the OS clipboard
			 * still holds this copy and leaves both the payload and the text/html
			 * unread.
			 */
			copyId: string;
	  };
