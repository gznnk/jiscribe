import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";

import { prepareAtomicWrite, type FileIdentity } from "./atomicWrite";
import { CanvasFileError } from "./canvasFileError";

/**
 * Writes a canvas file's contents as they are, creating the parent directory when
 * missing. Validating them is the caller's business.
 *
 * @param filePath The path to write, already through the caller's path gate
 * @param contents The whole file: a canvas file's text, or an image's bytes
 * @param expectedIdentity The file as it was read, which it must still be for
 *   the write to land; null when it was found missing and must still be.
 *   Omitted, whatever is there is replaced
 * @throws CanvasFileError when the write fails, or the file is not what
 *   `expectedIdentity` names any more; the file is left as it was
 */
export const writeCanvasContents = async (
	filePath: string,
	contents: string | Uint8Array,
	expectedIdentity?: FileIdentity | null,
): Promise<void> => {
	let isCommitted: boolean;
	try {
		await mkdir(dirname(filePath), { recursive: true });
		const prepared = await prepareAtomicWrite(filePath, contents);
		if (expectedIdentity === undefined) {
			await prepared.commit();
			isCommitted = true;
		} else {
			isCommitted = await prepared.commitIfUnchanged(expectedIdentity);
		}
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		throw new CanvasFileError(`failed to write file: ${reason}`);
	}
	if (!isCommitted) {
		throw new CanvasFileError(
			expectedIdentity === null
				? `refused to write: ${filePath} was created by something else while this edit was being made, and that file is kept. Read it and redo the edit`
				: `refused to write: ${filePath} was changed by something else while this edit was being made, and that change is kept. Read the file again and redo the edit`,
		);
	}
};
