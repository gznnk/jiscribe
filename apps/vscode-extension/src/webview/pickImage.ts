import type { PickedImage } from "@jiscribe/canvas";

import { createPendingRequests } from "./pendingRequests";
import type { ExtensionPostMessage } from "./resolveImage";
import { throwIfEditingPaused } from "./throwIfEditingPaused";
import type { ImagePickedMessage } from "../types/messages";

/**
 * The two halves of choosing an image: the function Canvas calls and the
 * Extension's answers coming back the other way.
 */
export interface WebviewImagePicker {
	/**
	 * Lets the user choose an image of the document's folder; handed to Canvas as
	 * its `pickImage` prop. Null when the user chose none, editing paused or not.
	 * Rejects when the Extension cannot list the folder or supply the file, and when
	 * editing is paused by the time the file's bytes are in.
	 */
	pickImage: () => Promise<PickedImage | null>;
	/** Settles the request an "imagePicked" message answers; ignores an unknown id. */
	handleImagePicked: (message: ImagePickedMessage) => void;
}

/**
 * Build the Webview's picker over the Extension message channel. The Extension
 * shows the picker and answers with a `src`; the bytes are fetched as for any
 * other image of the document.
 *
 * @param postMessage - sends a message to the Extension; called once per pickImage call
 * @param resolveImage - fetches the bytes of the file chosen (WebviewImageResolver)
 * @param isEditingPaused - read once the bytes are in (see throwIfEditingPaused)
 * @returns the picker to give Canvas plus the intake for imagePicked messages
 */
export function createWebviewImagePicker(
	postMessage: ExtensionPostMessage,
	resolveImage: (src: string) => Promise<Blob>,
	isEditingPaused: () => boolean,
): WebviewImagePicker {
	const pendingRequests = createPendingRequests<string | null>();

	return {
		pickImage: async () => {
			const src = await pendingRequests.open((requestId) => {
				postMessage({ type: "pickImage", requestId });
			});
			if (src === null) {
				return null;
			}
			const blob = await resolveImage(src);
			throwIfEditingPaused(isEditingPaused);
			return { src, blob };
		},

		handleImagePicked: (message) => {
			if (message.ok) {
				pendingRequests.resolve(message.requestId, message.src);
			} else {
				pendingRequests.reject(message.requestId, message.error);
			}
		},
	};
}
