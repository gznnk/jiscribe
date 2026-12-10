// The answer that hands an image's bytes back to the host, export_image's and a
// document tool's drawing alike, held to what one WebSocket frame can carry.

import { formatNumber, toBase64 } from "@jiscribe/ai-tools/client";

import type { ViewerOpOutcome } from "./useCanvasHostSocket";
import { MAX_WRITE_BODY_BYTES } from "../shared/fileApiRoute";

/** What the rest of the answer frame (its keys, requestId, text) is allowed beside the bytes */
const FRAME_ALLOWANCE_BYTES = 64 * 1024;

/**
 * The longest base64 the answer may carry: the host's socket drops a frame past
 * MAX_WRITE_BODY_BYTES, and with it the answer, which would leave the AI to sit
 * out the timeout
 */
export const MAX_EXPORTED_BASE64_LENGTH =
	MAX_WRITE_BODY_BYTES - FRAME_ALLOWANCE_BYTES;

/**
 * Encodes the bytes for the answer, or refuses when they would not fit in it.
 *
 * @param bytes The file as it is to be written
 * @param text What the answer says on success
 * @param narrowingHint How to get under the limit, as the refusal ends
 */
export const toExportOutcome = (
	bytes: Uint8Array,
	text: string,
	narrowingHint: string,
): ViewerOpOutcome => {
	const base64Length = Math.ceil(bytes.length / 3) * 4;
	if (base64Length > MAX_EXPORTED_BASE64_LENGTH) {
		const megabytes = (size: number) => formatNumber(size / (1024 * 1024));
		return {
			ok: false,
			text: `the image comes to ${megabytes(bytes.length)} MB, more than the ${megabytes((MAX_EXPORTED_BASE64_LENGTH / 4) * 3)} MB the viewer can hand back; ${narrowingHint}`,
		};
	}
	return { ok: true, text, exportedImageBase64: toBase64(bytes) };
};
