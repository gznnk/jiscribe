import { createPendingRequests } from "./pendingRequests";
import type {
	ImageResolvedMessage,
	WebviewToExtensionMessage,
} from "../types/messages";

/** Sends a message to the Extension (acquireVsCodeApi().postMessage). */
export type ExtensionPostMessage = (message: WebviewToExtensionMessage) => void;

/**
 * The two halves of the image channel: the function Canvas calls and the
 * Extension's answers coming back the other way. They share the pending requests,
 * so both come from one {@link createWebviewImageResolver} call.
 */
export interface WebviewImageResolver {
	/**
	 * Resolves an `image` shape's `src` to its bytes; handed to Canvas as its
	 * `resolveImage` prop. Rejects when the Extension cannot supply the file.
	 */
	resolveImage: (src: string) => Promise<Blob>;
	/** Settles the request an "imageResolved" message answers; ignores an unknown id. */
	handleImageResolved: (message: ImageResolvedMessage) => void;
}

/** Decode base64 image bytes into a typed Blob (no data-URL header involved). */
const base64ToBlob = (base64: string, mimeType: string): Blob => {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}
	return new Blob([bytes], { type: mimeType });
};

/**
 * Build the Webview's image resolver over the Extension message channel.
 *
 * The Webview cannot read the workspace itself, so every `src` becomes a
 * resolveImage round trip identified by a request id, and the matching
 * imageResolved settles it. Nothing is cached here, but the canvas asks once per
 * `src` per mount for the shapes it draws, so an image edited on disk shows its new
 * contents only once the page is rebuilt (on reopening the document, or when its tab
 * is hidden and shown again: #138 discards the hidden Webview) or the file is chosen
 * again, which asks every time (createWebviewImagePicker).
 *
 * @param postMessage - sends a message to the Extension; called once per resolveImage call
 * @returns the resolver to give Canvas plus the intake for imageResolved messages
 */
export function createWebviewImageResolver(
	postMessage: ExtensionPostMessage,
): WebviewImageResolver {
	const pendingRequests = createPendingRequests<Blob>();

	return {
		resolveImage: (src) =>
			pendingRequests.open((requestId) => {
				postMessage({ type: "resolveImage", requestId, src });
			}),

		handleImageResolved: (message) => {
			if (message.ok) {
				pendingRequests.resolve(
					message.requestId,
					base64ToBlob(message.base64, message.mimeType),
				);
			} else {
				pendingRequests.reject(message.requestId, message.error);
			}
		},
	};
}
