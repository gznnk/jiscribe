// Asks the host what `src` a dropped image file is to be named by. The host finds
// the file by its name and its bytes' hash, so the image itself is not sent.

import { takeDocImageFingerprint } from "@jiscribe/doc";

import { SESSION_TOKEN_HEADER } from "../shared/fileApiRoute";
import {
	IMAGE_SRC_API_PATHNAME,
	type ImageSrcRequestBody,
} from "../shared/imageSrcRoute";

/**
 * Builds the finder the canvas is given for one open document.
 *
 * @param docRelPath Workspace-relative path of the open file, exactly as the host
 *   sent it. Its directory is the one the host searches
 * @param sessionToken The token of the host session that sent it
 * @returns A finder answering with the `src`, or null when the file is not in that
 *   directory. It rejects when the file cannot be read, and when the host does not
 *   answer with either
 */
export function createDroppedImageSrcFinder(
	docRelPath: string,
	sessionToken: string,
): (image: File) => Promise<string | null> {
	return async (image) => {
		const requestBody: ImageSrcRequestBody = {
			docPath: docRelPath,
			...(await takeDocImageFingerprint(image)),
		};
		const response = await fetch(IMAGE_SRC_API_PATHNAME, {
			method: "POST",
			headers: {
				[SESSION_TOKEN_HEADER]: sessionToken,
				"Content-Type": "application/json",
			},
			body: JSON.stringify(requestBody),
		});
		if (!response.ok) {
			throw new Error(`${response.status} ${response.statusText}`);
		}
		const body: unknown = await response.json();
		if (typeof body === "object" && body !== null && "src" in body) {
			const { src } = body;
			if (src === null || typeof src === "string") {
				return src;
			}
		}
		throw new Error("the canvas host answered without a src");
	};
}
