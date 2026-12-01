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
			/** The kind's answer; its `text` is what the OS clipboard is written. */
			content: ObjectPartClipboardContent;
	  };
