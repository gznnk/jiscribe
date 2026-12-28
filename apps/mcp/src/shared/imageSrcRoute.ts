// The route on which the viewer asks what `src` an image file a person dropped on
// the canvas is to be named by. The browser does not say where the file lies, so
// the host looks for the same file in the document's directory.

import type { DocImageFingerprint } from "@jiscribe/doc";

/** Asked with POST and the session token, as a host action is */
export const IMAGE_SRC_API_PATHNAME = "/api/image-src";

export type ImageSrcRequestBody = DocImageFingerprint & {
	/**
	 * Workspace-relative path of the document the image is for, as the host sent it
	 * on the frame that opened it. Its directory is the one searched
	 */
	docPath: string;
};

/** `src` is null when the document's directory holds no such file */
export type ImageSrcResponse = { src: string | null };
