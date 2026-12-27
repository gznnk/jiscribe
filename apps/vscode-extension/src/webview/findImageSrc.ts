import { takeDocImageFingerprint } from "@jiscribe/doc";

import { createPendingRequests } from "./pendingRequests";
import type { ExtensionPostMessage } from "./resolveImage";
import type { ImageSrcFoundMessage } from "../types/messages";

/**
 * The two halves of the search for a dropped image: the function Canvas calls and
 * the Extension's answers coming back the other way.
 */
export interface WebviewImageSrcFinder {
	/**
	 * Says what `src` a dropped image is to be named by, or null when it is not in
	 * the document's folder; handed to Canvas as its `findImageSrc` prop. Rejects
	 * when the file cannot be read or the Extension cannot search, and when editing
	 * is paused by the time the answer is in.
	 */
	findImageSrc: (image: File) => Promise<string | null>;
	/** Settles the request an "imageSrcFound" message answers; ignores an unknown id. */
	handleImageSrcFound: (message: ImageSrcFoundMessage) => void;
}

/**
 * Build the Webview's finder over the Extension message channel. The Webview is
 * not told where a dropped file lies and cannot read the folder, so the Extension
 * looks for the same file there; it is sent the file's fingerprint, not its bytes.
 *
 * @param postMessage - sends a message to the Extension; called once per findImageSrc call
 * @param isEditingPaused - read when an answer arrives: an image placed while commits are refused would show on the canvas and never reach the file
 * @returns the finder to give Canvas plus the intake for imageSrcFound messages
 */
export function createWebviewImageSrcFinder(
	postMessage: ExtensionPostMessage,
	isEditingPaused: () => boolean,
): WebviewImageSrcFinder {
	const pendingRequests = createPendingRequests<string | null>();

	return {
		findImageSrc: async (image) => {
			const fingerprint = await takeDocImageFingerprint(image);
			const src = await pendingRequests.open((requestId) => {
				postMessage({ type: "findImageSrc", requestId, image: fingerprint });
			});
			if (isEditingPaused()) {
				throw new Error("Editing is paused until the document's text parses");
			}
			return src;
		},

		handleImageSrcFound: (message) => {
			if (message.ok) {
				pendingRequests.resolve(message.requestId, message.src);
			} else {
				pendingRequests.reject(message.requestId, message.error);
			}
		},
	};
}
